
-- Grant execute on security-definer helper functions to authenticated users.
-- These functions are called from RLS policies; without EXECUTE the policies
-- fail with "permission denied for function".
grant execute on function public.is_org_member(uuid, uuid) to authenticated;
grant execute on function public.org_role_of(uuid, uuid) to authenticated;
grant execute on function public.has_item_access(uuid, uuid) to authenticated;

-- Allow the item owner to always read their own vault_items rows.
-- Without this, the item_keys INSERT policy (which SELECTs vault_items to
-- verify ownership) hits the existing "viewers with key can read item" policy
-- and fails on brand-new items that have no item_key entry yet.
create policy "owner can read own items"
  on public.vault_items for select to authenticated
  using (owner_id = auth.uid());
