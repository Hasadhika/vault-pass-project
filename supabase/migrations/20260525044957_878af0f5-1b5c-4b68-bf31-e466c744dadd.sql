
alter function public.handle_new_user() set search_path = public;
alter function public.touch_updated_at() set search_path = public;

revoke execute on function public.is_org_member(uuid, uuid) from public, anon, authenticated;
revoke execute on function public.org_role_of(uuid, uuid) from public, anon, authenticated;
revoke execute on function public.has_item_access(uuid, uuid) from public, anon, authenticated;
revoke execute on function public.handle_new_user() from public, anon, authenticated;
revoke execute on function public.touch_updated_at() from public, anon, authenticated;
