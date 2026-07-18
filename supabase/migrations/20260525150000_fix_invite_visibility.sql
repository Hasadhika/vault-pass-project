
-- Fix invite visibility: the original policies referenced auth.users which is
-- not accessible to the authenticated role, so the invitee's email filter
-- always returned empty and invites were never shown to recipients.
-- Use public.profiles instead (accessible to authenticated via existing policy).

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

-- Allow an invited user to add themselves as a member when accepting their invite.
-- The original policy only allowed owner/admin inserts and owner bootstrap,
-- so accepted invitees could never actually join.
drop policy if exists "owner/admin can add members" on public.organization_members;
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
          and oi.status = 'pending'
      )
    )
  );
