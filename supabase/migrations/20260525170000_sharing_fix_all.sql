
-- ============================================================
-- COMPREHENSIVE SHARING FIX — safe to run multiple times
-- Run this entire block in Supabase SQL Editor
-- ============================================================

-- 1. Ensure helper functions are callable by authenticated users
--    (RLS policies call these; without EXECUTE the policies silently fail)
grant execute on function public.is_org_member(uuid, uuid) to authenticated;
grant execute on function public.org_role_of(uuid, uuid) to authenticated;
grant execute on function public.has_item_access(uuid, uuid) to authenticated;

-- 2. Owner must always be able to read their own vault items
--    (without this the item_keys INSERT policy can't verify ownership)
drop policy if exists "owner can read own items" on public.vault_items;
create policy "owner can read own items"
  on public.vault_items for select to authenticated
  using (owner_id = auth.uid());

-- 3. item_keys UPDATE — needed when upsert hits a conflict (re-sharing)
drop policy if exists "item owner updates keys" on public.item_keys;
create policy "item owner updates keys"
  on public.item_keys for update to authenticated
  using (exists(
    select 1 from public.vault_items v
    where v.id = item_id and v.owner_id = auth.uid()
  ));

-- 4. direct_shares UPDATE — needed when upsert hits a conflict (re-sharing same person)
drop policy if exists "sharer can update direct share" on public.direct_shares;
create policy "sharer can update direct share"
  on public.direct_shares for update to authenticated
  using (shared_by = auth.uid());

-- 5. shared_items UPDATE — needed when upsert hits a conflict (re-sharing to same org)
drop policy if exists "item owner can update shared" on public.shared_items;
create policy "item owner can update shared"
  on public.shared_items for update to authenticated
  using (exists(
    select 1 from public.vault_items v
    where v.id = item_id and v.owner_id = auth.uid()
  ));

-- 6. Fix invite visibility — auth.users is not accessible to authenticated role;
--    use public.profiles instead
drop policy if exists "invitee or org admin can view invite" on public.organization_invites;
create policy "invitee or org admin can view invite"
  on public.organization_invites for select to authenticated
  using (
    lower(email) = lower((select email from public.profiles where id = auth.uid()))
    or public.org_role_of(org_id, auth.uid()) in ('owner', 'admin')
  );

drop policy if exists "invitee or admin can update invite" on public.organization_invites;
create policy "invitee or admin can update invite"
  on public.organization_invites for update to authenticated
  using (
    lower(email) = lower((select email from public.profiles where id = auth.uid()))
    or public.org_role_of(org_id, auth.uid()) in ('owner', 'admin')
  );

-- 7. org admin invite delete
drop policy if exists "org admin can delete invite" on public.organization_invites;
create policy "org admin can delete invite"
  on public.organization_invites for delete to authenticated
  using (public.org_role_of(org_id, auth.uid()) in ('owner', 'admin'));

-- 8. organization_members INSERT — allow invitees to join themselves
--    (checks 'pending' OR 'accepted' because the invite is marked accepted BEFORE the insert)
drop policy if exists "owner/admin can add members" on public.organization_members;
drop policy if exists "owner/admin can add members or invitee joins" on public.organization_members;
create policy "owner/admin can add members or invitee joins"
  on public.organization_members for insert to authenticated
  with check (
    public.org_role_of(org_id, auth.uid()) in ('owner', 'admin')
    or (user_id = auth.uid() and role = 'owner')
    or (
      user_id = auth.uid()
      and role = 'member'
      and exists (
        select 1 from public.organization_invites oi
        where oi.org_id = organization_members.org_id
          and lower(oi.email) = lower((select email from public.profiles where id = auth.uid()))
          and oi.status in ('pending', 'accepted')
      )
    )
  );

-- 9. organization_members UPDATE — allow role changes
drop policy if exists "owner/admin can update member roles" on public.organization_members;
create policy "owner/admin can update member roles"
  on public.organization_members for update to authenticated
  using  (public.org_role_of(org_id, auth.uid()) in ('owner', 'admin'))
  with check (public.org_role_of(org_id, auth.uid()) in ('owner', 'admin'));

-- 10. organizations description column
alter table public.organizations add column if not exists description text;

-- 11. direct_shares table (create if first time running)
create table if not exists public.direct_shares (
  id uuid primary key default gen_random_uuid(),
  item_id uuid not null references public.vault_items(id) on delete cascade,
  shared_by uuid not null references auth.users(id) on delete cascade,
  shared_with uuid not null references auth.users(id) on delete cascade,
  shared_at timestamptz not null default now(),
  unique (item_id, shared_with)
);
alter table public.direct_shares enable row level security;

drop policy if exists "sharer or recipient can view direct share" on public.direct_shares;
create policy "sharer or recipient can view direct share"
  on public.direct_shares for select to authenticated
  using (shared_by = auth.uid() or shared_with = auth.uid());

drop policy if exists "item owner can create direct share" on public.direct_shares;
create policy "item owner can create direct share"
  on public.direct_shares for insert to authenticated
  with check (
    shared_by = auth.uid()
    and exists(select 1 from public.vault_items v where v.id = item_id and v.owner_id = auth.uid())
  );

drop policy if exists "sharer can revoke direct share" on public.direct_shares;
create policy "sharer can revoke direct share"
  on public.direct_shares for delete to authenticated
  using (shared_by = auth.uid());
