
-- Direct user-to-user share tracking
create table public.direct_shares (
  id uuid primary key default gen_random_uuid(),
  item_id uuid not null references public.vault_items(id) on delete cascade,
  shared_by uuid not null references auth.users(id) on delete cascade,
  shared_with uuid not null references auth.users(id) on delete cascade,
  shared_at timestamptz not null default now(),
  unique (item_id, shared_with)
);
alter table public.direct_shares enable row level security;

create policy "sharer or recipient can view direct share"
  on public.direct_shares for select to authenticated
  using (shared_by = auth.uid() or shared_with = auth.uid());

create policy "item owner can create direct share"
  on public.direct_shares for insert to authenticated
  with check (
    shared_by = auth.uid()
    and exists(select 1 from public.vault_items v where v.id = item_id and v.owner_id = auth.uid())
  );

create policy "sharer can revoke direct share"
  on public.direct_shares for delete to authenticated
  using (shared_by = auth.uid());

-- Allow item owner to update item_keys (needed for upsert during sharing)
create policy "item owner updates keys"
  on public.item_keys for update to authenticated
  using (exists(select 1 from public.vault_items v where v.id = item_id and v.owner_id = auth.uid()));

-- Allow invite deletion (for revoke functionality)
create policy "org admin can delete invite"
  on public.organization_invites for delete to authenticated
  using (public.org_role_of(org_id, auth.uid()) in ('owner','admin'));
