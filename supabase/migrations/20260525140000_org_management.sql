
-- Add description column to organizations
alter table public.organizations add column if not exists description text;

-- Allow owner/admin to update member roles
create policy "owner/admin can update member roles"
  on public.organization_members for update to authenticated
  using  (public.org_role_of(org_id, auth.uid()) in ('owner', 'admin'))
  with check (public.org_role_of(org_id, auth.uid()) in ('owner', 'admin'));
