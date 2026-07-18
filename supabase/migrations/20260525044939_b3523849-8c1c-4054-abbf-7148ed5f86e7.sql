
-- Enums
create type public.org_role as enum ('owner', 'admin', 'member');
create type public.invite_status as enum ('pending', 'accepted', 'declined', 'revoked');
create type public.vault_item_type as enum ('password', 'note', 'card');

-- Profiles
create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text,
  display_name text,
  public_key text,
  encrypted_private_key text,
  pk_iv text,
  pk_salt text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.profiles enable row level security;

create policy "profiles readable by authenticated"
  on public.profiles for select to authenticated using (true);
create policy "users update own profile"
  on public.profiles for update to authenticated using (auth.uid() = id);
create policy "users insert own profile"
  on public.profiles for insert to authenticated with check (auth.uid() = id);

-- Auto-create profile on signup
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, email)
  values (new.id, new.email)
  on conflict (id) do nothing;
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Organizations
create table public.organizations (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  owner_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);
alter table public.organizations enable row level security;

create table public.organization_members (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role public.org_role not null default 'member',
  created_at timestamptz not null default now(),
  unique (org_id, user_id)
);
alter table public.organization_members enable row level security;

-- Security definer functions to avoid recursive RLS
create or replace function public.is_org_member(_org uuid, _user uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists(select 1 from public.organization_members where org_id = _org and user_id = _user)
$$;

create or replace function public.org_role_of(_org uuid, _user uuid)
returns public.org_role language sql stable security definer set search_path = public as $$
  select role from public.organization_members where org_id = _org and user_id = _user
$$;

-- Org policies
create policy "members can view org"
  on public.organizations for select to authenticated
  using (public.is_org_member(id, auth.uid()) or owner_id = auth.uid());
create policy "anyone can create org"
  on public.organizations for insert to authenticated with check (owner_id = auth.uid());
create policy "owner can update org"
  on public.organizations for update to authenticated using (owner_id = auth.uid());
create policy "owner can delete org"
  on public.organizations for delete to authenticated using (owner_id = auth.uid());

-- Member policies
create policy "members can view members"
  on public.organization_members for select to authenticated
  using (public.is_org_member(org_id, auth.uid()));
create policy "owner/admin can add members"
  on public.organization_members for insert to authenticated
  with check (
    public.org_role_of(org_id, auth.uid()) in ('owner','admin')
    or (user_id = auth.uid() and role = 'owner')  -- bootstrap on create
  );
create policy "owner/admin can remove members"
  on public.organization_members for delete to authenticated
  using (public.org_role_of(org_id, auth.uid()) in ('owner','admin') or user_id = auth.uid());

-- Invites
create table public.organization_invites (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete cascade,
  email text not null,
  invited_by uuid not null references auth.users(id) on delete cascade,
  status public.invite_status not null default 'pending',
  created_at timestamptz not null default now(),
  responded_at timestamptz
);
alter table public.organization_invites enable row level security;

create policy "invitee or org admin can view invite"
  on public.organization_invites for select to authenticated
  using (
    lower(email) = lower((select email from auth.users where id = auth.uid()))
    or public.org_role_of(org_id, auth.uid()) in ('owner','admin')
  );
create policy "org admin can create invite"
  on public.organization_invites for insert to authenticated
  with check (public.org_role_of(org_id, auth.uid()) in ('owner','admin') and invited_by = auth.uid());
create policy "invitee or admin can update invite"
  on public.organization_invites for update to authenticated
  using (
    lower(email) = lower((select email from auth.users where id = auth.uid()))
    or public.org_role_of(org_id, auth.uid()) in ('owner','admin')
  );

-- Vault items (encrypted blobs)
create table public.vault_items (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  type public.vault_item_type not null,
  ciphertext text not null,
  iv text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.vault_items enable row level security;

-- Item keys (per-recipient wrapped item-key)
create table public.item_keys (
  id uuid primary key default gen_random_uuid(),
  item_id uuid not null references public.vault_items(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  wrapped_key text not null,
  created_at timestamptz not null default now(),
  unique (item_id, user_id)
);
alter table public.item_keys enable row level security;

create or replace function public.has_item_access(_item uuid, _user uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists(select 1 from public.item_keys where item_id = _item and user_id = _user)
$$;

-- Vault item policies
create policy "viewers with key can read item"
  on public.vault_items for select to authenticated
  using (public.has_item_access(id, auth.uid()));
create policy "owner inserts item"
  on public.vault_items for insert to authenticated
  with check (owner_id = auth.uid());
create policy "owner updates item"
  on public.vault_items for update to authenticated using (owner_id = auth.uid());
create policy "owner deletes item"
  on public.vault_items for delete to authenticated using (owner_id = auth.uid());

-- Item key policies
create policy "users see own item keys"
  on public.item_keys for select to authenticated using (user_id = auth.uid());
create policy "item owner inserts keys"
  on public.item_keys for insert to authenticated
  with check (exists(select 1 from public.vault_items v where v.id = item_id and v.owner_id = auth.uid()));
create policy "item owner deletes keys"
  on public.item_keys for delete to authenticated
  using (exists(select 1 from public.vault_items v where v.id = item_id and v.owner_id = auth.uid()));

-- Shared items pointers
create table public.shared_items (
  id uuid primary key default gen_random_uuid(),
  item_id uuid not null references public.vault_items(id) on delete cascade,
  org_id uuid not null references public.organizations(id) on delete cascade,
  shared_by uuid not null references auth.users(id) on delete cascade,
  shared_at timestamptz not null default now(),
  unique (item_id, org_id)
);
alter table public.shared_items enable row level security;

create policy "org members see shared pointers"
  on public.shared_items for select to authenticated
  using (public.is_org_member(org_id, auth.uid()));
create policy "item owner shares"
  on public.shared_items for insert to authenticated
  with check (
    shared_by = auth.uid()
    and exists(select 1 from public.vault_items v where v.id = item_id and v.owner_id = auth.uid())
    and public.is_org_member(org_id, auth.uid())
  );
create policy "item owner unshares"
  on public.shared_items for delete to authenticated
  using (exists(select 1 from public.vault_items v where v.id = item_id and v.owner_id = auth.uid()));

-- Updated_at triggers
create or replace function public.touch_updated_at()
returns trigger language plpgsql as $$
begin new.updated_at = now(); return new; end;
$$;
create trigger touch_vault_items before update on public.vault_items
  for each row execute function public.touch_updated_at();
create trigger touch_profiles before update on public.profiles
  for each row execute function public.touch_updated_at();
