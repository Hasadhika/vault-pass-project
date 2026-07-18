
-- The item_keys INSERT/UPDATE policies previously used a subquery like:
--   exists(select 1 from vault_items where id = item_id and owner_id = auth.uid())
-- That subquery goes through vault_items' own RLS, which calls has_item_access(),
-- which reads item_keys — a circular path that PostgreSQL resolves to FALSE,
-- causing "new row violates row-level security policy for table item_keys".
--
-- Fix: replace every vault_items ownership subquery with a security-definer
-- function that bypasses RLS and checks ownership directly.

-- 1. Security-definer ownership checker (bypasses vault_items RLS entirely)
create or replace function public.is_item_owner(_item uuid, _user uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists(select 1 from public.vault_items where id = _item and owner_id = _user)
$$;
grant execute on function public.is_item_owner(uuid, uuid) to authenticated;

-- 2. item_keys INSERT — rewritten to use is_item_owner
drop policy if exists "item owner inserts keys" on public.item_keys;
create policy "item owner inserts keys"
  on public.item_keys for insert to authenticated
  with check (public.is_item_owner(item_id, auth.uid()));

-- 3. item_keys UPDATE — rewritten to use is_item_owner
drop policy if exists "item owner updates keys" on public.item_keys;
create policy "item owner updates keys"
  on public.item_keys for update to authenticated
  using  (public.is_item_owner(item_id, auth.uid()))
  with check (public.is_item_owner(item_id, auth.uid()));

-- 4. item_keys DELETE — rewritten to use is_item_owner
drop policy if exists "item owner deletes keys" on public.item_keys;
create policy "item owner deletes keys"
  on public.item_keys for delete to authenticated
  using (public.is_item_owner(item_id, auth.uid()));

-- 5. direct_shares INSERT — rewritten to use is_item_owner
drop policy if exists "item owner can create direct share" on public.direct_shares;
create policy "item owner can create direct share"
  on public.direct_shares for insert to authenticated
  with check (
    shared_by = auth.uid()
    and public.is_item_owner(item_id, auth.uid())
  );

-- 6. direct_shares UPDATE — rewritten to use is_item_owner
drop policy if exists "sharer can update direct share" on public.direct_shares;
create policy "sharer can update direct share"
  on public.direct_shares for update to authenticated
  using (shared_by = auth.uid() and public.is_item_owner(item_id, auth.uid()));

-- 7. shared_items INSERT — rewritten to use is_item_owner
drop policy if exists "item owner shares" on public.shared_items;
create policy "item owner shares"
  on public.shared_items for insert to authenticated
  with check (
    shared_by = auth.uid()
    and public.is_item_owner(item_id, auth.uid())
    and public.is_org_member(org_id, auth.uid())
  );

-- 8. shared_items UPDATE — rewritten to use is_item_owner
drop policy if exists "item owner can update shared" on public.shared_items;
create policy "item owner can update shared"
  on public.shared_items for update to authenticated
  using  (public.is_item_owner(item_id, auth.uid()))
  with check (public.is_item_owner(item_id, auth.uid()));

-- 9. shared_items DELETE — rewritten to use is_item_owner
drop policy if exists "item owner unshares" on public.shared_items;
create policy "item owner unshares"
  on public.shared_items for delete to authenticated
  using (public.is_item_owner(item_id, auth.uid()));

-- Also ensure the basic grants are in place (safe to run again)
grant execute on function public.is_org_member(uuid, uuid) to authenticated;
grant execute on function public.org_role_of(uuid, uuid) to authenticated;
grant execute on function public.has_item_access(uuid, uuid) to authenticated;
