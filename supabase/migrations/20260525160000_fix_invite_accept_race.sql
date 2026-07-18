
-- The previous policy checked oi.status = 'pending' but respondInvite() updates
-- the invite to 'accepted' BEFORE inserting the member, so the check always failed.
-- Allow 'accepted' status too so the member insert succeeds after the status update.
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
