
-- Replace RLS-based upserts with SECURITY DEFINER RPCs.
-- The RPCs enforce ownership explicitly in the function body and bypass
-- the RLS circular-dependency issues on item_keys / direct_shares / shared_items.

-- 1. Share an item key with any target user (called once per recipient)
create or replace function public.share_item_key(
  _item_id   uuid,
  _user_id   uuid,
  _wrapped   text
) returns void language plpgsql security definer set search_path = public as $$
begin
  -- Caller must own the vault item
  if not public.is_item_owner(_item_id, auth.uid()) then
    raise exception 'You do not own this item';
  end if;

  insert into public.item_keys (item_id, user_id, wrapped_key)
  values (_item_id, _user_id, _wrapped)
  on conflict (item_id, user_id)
  do update set wrapped_key = excluded.wrapped_key;
end;
$$;
grant execute on function public.share_item_key(uuid, uuid, text) to authenticated;

-- 2. Record a direct user-to-user share
create or replace function public.record_direct_share(
  _item_id     uuid,
  _shared_with uuid
) returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_item_owner(_item_id, auth.uid()) then
    raise exception 'You do not own this item';
  end if;

  insert into public.direct_shares (item_id, shared_by, shared_with)
  values (_item_id, auth.uid(), _shared_with)
  on conflict (item_id, shared_with)
  do update set shared_at = now();
end;
$$;
grant execute on function public.record_direct_share(uuid, uuid) to authenticated;

-- 3. Record an org-level share pointer
create or replace function public.record_org_share(
  _item_id uuid,
  _org_id  uuid
) returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_item_owner(_item_id, auth.uid()) then
    raise exception 'You do not own this item';
  end if;
  if not public.is_org_member(_org_id, auth.uid()) then
    raise exception 'You are not a member of this org';
  end if;

  insert into public.shared_items (item_id, org_id, shared_by)
  values (_item_id, _org_id, auth.uid())
  on conflict (item_id, org_id)
  do update set shared_by = auth.uid();
end;
$$;
grant execute on function public.record_org_share(uuid, uuid) to authenticated;

-- Make sure the ownership helper exists
create or replace function public.is_item_owner(_item uuid, _user uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists(select 1 from public.vault_items where id = _item and owner_id = _user)
$$;
grant execute on function public.is_item_owner(uuid, uuid) to authenticated;
grant execute on function public.is_org_member(uuid, uuid) to authenticated;
grant execute on function public.org_role_of(uuid, uuid) to authenticated;
grant execute on function public.has_item_access(uuid, uuid) to authenticated;
