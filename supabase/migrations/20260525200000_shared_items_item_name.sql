
-- Add item_name to shared_items so members who don't have the decryption key
-- can still see a human-readable label for what was shared.

alter table public.shared_items add column if not exists item_name text;

-- Replace record_org_share with a version that also stores item_name.
-- Default null keeps backwards-compat with any existing callers.
create or replace function public.record_org_share(
  _item_id   uuid,
  _org_id    uuid,
  _item_name text default null
) returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_item_owner(_item_id, auth.uid()) then
    raise exception 'You do not own this item';
  end if;
  if not public.is_org_member(_org_id, auth.uid()) then
    raise exception 'You are not a member of this org';
  end if;

  insert into public.shared_items (item_id, org_id, shared_by, item_name)
  values (_item_id, _org_id, auth.uid(), _item_name)
  on conflict (item_id, org_id)
  do update set
    shared_by  = auth.uid(),
    item_name  = coalesce(excluded.item_name, shared_items.item_name);
end;
$$;

-- Re-grant: signature changed (added _item_name), so the old grant needs refreshing.
grant execute on function public.record_org_share(uuid, uuid, text) to authenticated;
