import { createFileRoute, Link, Outlet, useRouterState } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { Plus, Users, Mail, Check, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { supabase } from "@/integrations/supabase/client";
import { useSession } from "@/lib/session-store";
import { toast } from "sonner";

export const Route = createFileRoute("/app/orgs")({ component: OrgsRouteComponent });

function OrgsRouteComponent() {
  const isChild = useRouterState({
    select: (s) => s.location.pathname.replace(/\/$/, "") !== "/app/orgs",
  });
  if (isChild) return <Outlet />;
  return <OrgsPage />;
}

interface Org { id: string; name: string; owner_id: string }
interface Invite { id: string; org_id: string; email: string; status: string; organizations?: { name: string } | null }

function OrgsPage() {
  const s = useSession();
  const [orgs, setOrgs] = useState<Org[]>([]);
  const [invites, setInvites] = useState<Invite[]>([]);
  const [open, setOpen] = useState(false);

  async function load() {
    const [o, i] = await Promise.all([
      supabase.from("organizations").select("id,name,owner_id").order("created_at", { ascending: false }),
      supabase.from("organization_invites").select("id,org_id,email,status,organizations(name)").eq("status", "pending"),
    ]);
    setOrgs((o.data as Org[]) ?? []);
    setInvites((i.data as unknown as Invite[]) ?? []);
  }
  useEffect(() => { if (s.status === "unlocked") load(); }, [s.status]);

  async function createOrg(name: string) {
    if (!s.userId) return;
    const { data, error } = await supabase.from("organizations").insert({ name, owner_id: s.userId }).select("id").single();
    if (error) { toast.error(error.message); return; }
    const { error: mErr } = await supabase.from("organization_members").insert({ org_id: data.id, user_id: s.userId, role: "owner" });
    if (mErr) { toast.error(mErr.message); return; }
    toast.success("Organization created");
    setOpen(false);
    load();
  }

  async function respondInvite(inv: Invite, accept: boolean) {
    const status = accept ? "accepted" : "declined";
    const { error } = await supabase.from("organization_invites").update({ status, responded_at: new Date().toISOString() }).eq("id", inv.id);
    if (error) { toast.error(error.message); return; }
    if (accept && s.userId) {
      const { error: mErr } = await supabase.from("organization_members").insert({ org_id: inv.org_id, user_id: s.userId, role: "member" });
      if (mErr) toast.error(mErr.message);
    }
    toast.success(accept ? "Joined" : "Declined");
    load();
  }

  return (
    <div>
      <div className="flex items-end justify-between gap-4">
        <div><h1 className="font-display text-3xl">Organizations</h1><p className="text-sm text-muted-foreground">Share vault items with your team using zero-knowledge encryption.</p></div>
        <Dialog open={open} onOpenChange={setOpen}>
          <DialogTrigger asChild><Button><Plus className="h-4 w-4" /> New organization</Button></DialogTrigger>
          <NewOrgDialog onCreate={createOrg} />
        </Dialog>
      </div>

      {invites.length > 0 && (
        <div className="mt-8">
          <h2 className="text-sm font-medium uppercase tracking-wider text-muted-foreground">Pending invites</h2>
          <div className="mt-3 space-y-2">
            {invites.map((inv) => (
              <div key={inv.id} className="flex items-center justify-between rounded-xl border border-border bg-card p-4">
                <div className="flex items-center gap-3">
                  <Mail className="h-4 w-4 text-primary" />
                  <span>You were invited to <strong>{inv.organizations?.name ?? "an organization"}</strong></span>
                </div>
                <div className="flex gap-2">
                  <Button size="sm" onClick={() => respondInvite(inv, true)}><Check className="h-4 w-4" /> Accept</Button>
                  <Button size="sm" variant="outline" onClick={() => respondInvite(inv, false)}><X className="h-4 w-4" /> Decline</Button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="mt-8 grid gap-3">
        {orgs.length === 0 && <p className="rounded-xl border border-dashed border-border bg-card/40 p-10 text-center text-sm text-muted-foreground">No organizations yet. Create one to start sharing.</p>}
        {orgs.map((o) => (
          <Link key={o.id} to="/app/orgs/$orgId" params={{ orgId: o.id }} className="flex items-center justify-between rounded-xl border border-border bg-card p-4 hover:shadow-elegant">
            <div className="flex items-center gap-3">
              <div className="grid h-10 w-10 place-items-center rounded-lg bg-primary/10 text-primary"><Users className="h-5 w-5" /></div>
              <div><p className="font-medium">{o.name}</p><p className="text-xs text-muted-foreground">{o.owner_id === s.userId ? "Owner" : "Member"}</p></div>
            </div>
            <span className="text-xs text-muted-foreground">Manage →</span>
          </Link>
        ))}
      </div>
    </div>
  );
}

function NewOrgDialog({ onCreate }: { onCreate: (name: string) => void }) {
  const [name, setName] = useState("");
  return (
    <DialogContent>
      <DialogHeader><DialogTitle>Create organization</DialogTitle></DialogHeader>
      <div><Label>Name</Label><Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Acme Inc." /></div>
      <DialogFooter><Button onClick={() => onCreate(name)} disabled={!name}>Create</Button></DialogFooter>
    </DialogContent>
  );
}
