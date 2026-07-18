import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import {
  ArrowLeft, ChevronDown, ChevronUp, Copy, Crown, Eye, EyeOff,
  ExternalLink, KeyRound, Mail, MoreHorizontal, RefreshCw,
  Settings, Share2, Shield, ShieldAlert, StickyNote, Trash2,
  UserMinus, UserPlus, Users, X, LogOut, AlertTriangle,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import {
  Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle, DialogTrigger,
} from "@/components/ui/dialog";
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem,
  DropdownMenuSeparator, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Checkbox } from "@/components/ui/checkbox";
import { Textarea } from "@/components/ui/textarea";
import { supabase } from "@/integrations/supabase/client";
import { useSession } from "@/lib/session-store";
import { useVaultItems } from "@/lib/use-vault";
import { shareItemWithOrg, type PasswordPayload, type NotePayload } from "@/lib/cloud-vault";
import { toast } from "sonner";

export const Route = createFileRoute("/app/orgs/$orgId")({ component: OrgDetail });

type OrgRole = "owner" | "admin" | "member";

interface Org { id: string; name: string; description: string | null; owner_id: string }
interface Member {
  id: string; user_id: string; role: OrgRole;
  profiles?: { email: string | null; display_name: string | null } | null;
}
interface Shared { id: string; item_id: string; item_name: string | null; shared_by: string; shared_at: string }
interface PendingInvite { id: string; email: string; invited_by: string; created_at: string }

const ROLE_CONFIG: Record<OrgRole, { label: string; variant: "default" | "secondary" | "outline"; icon: typeof Crown }> = {
  owner: { label: "Owner", variant: "default", icon: Crown },
  admin: { label: "Admin", variant: "secondary", icon: Shield },
  member: { label: "Member", variant: "outline", icon: Users },
};

function OrgDetail() {
  const { orgId } = Route.useParams();
  const s = useSession();
  const nav = useNavigate();
  const [org, setOrg] = useState<Org | null>(null);
  const [members, setMembers] = useState<Member[]>([]);
  const [shared, setShared] = useState<Shared[]>([]);
  const [pendingInvites, setPendingInvites] = useState<PendingInvite[]>([]);
  const [inviteEmail, setInviteEmail] = useState("");
  const [inviteBusy, setInviteBusy] = useState(false);
  const { data: items = [] } = useVaultItems(); // all types — needed for shared item decryption
  const [shareOpen, setShareOpen] = useState(false);
  const [selectedItem, setSelectedItem] = useState("");
  const [selectedMembers, setSelectedMembers] = useState<string[]>([]);
  const [settingsName, setSettingsName] = useState("");
  const [settingsDesc, setSettingsDesc] = useState("");
  const [settingsBusy, setSettingsBusy] = useState(false);
  const [deleteConfirm, setDeleteConfirm] = useState("");
  const [transferTarget, setTransferTarget] = useState("");
  const [transferOpen, setTransferOpen] = useState(false);
  const [leaveOpen, setLeaveOpen] = useState(false);
  const [expandedSharedId, setExpandedSharedId] = useState<string | null>(null);
  const [shownPasswords, setShownPasswords] = useState<Record<string, boolean>>({});

  async function load() {
    const [o, m, sh, inv] = await Promise.all([
      supabase.from("organizations").select("id,name,description,owner_id").eq("id", orgId).maybeSingle(),
      supabase.from("organization_members").select("id,user_id,role").eq("org_id", orgId),
      supabase.from("shared_items").select("id,item_id,item_name,shared_by,shared_at").eq("org_id", orgId).order("shared_at", { ascending: false }),
      supabase.from("organization_invites").select("id,email,invited_by,created_at").eq("org_id", orgId).eq("status", "pending").order("created_at", { ascending: false }),
    ]);
    setOrg(o.data as Org | null);
    if (o.data) { setSettingsName(o.data.name); setSettingsDesc(o.data.description ?? ""); }
    const memberRows = (m.data as Member[]) ?? [];
    const ids = memberRows.map((mm) => mm.user_id);
    if (ids.length) {
      const { data: profs } = await supabase.from("profiles").select("id,email,display_name").in("id", ids);
      const map = new Map((profs ?? []).map((p) => [p.id, p]));
      for (const mm of memberRows) {
        const p = map.get(mm.user_id);
        if (p) mm.profiles = { email: p.email, display_name: p.display_name };
      }
    }
    setMembers(memberRows);
    setShared((sh.data as Shared[]) ?? []);
    setPendingInvites((inv.data as PendingInvite[]) ?? []);
  }

  useEffect(() => { if (s.status === "unlocked") load(); }, [s.status, orgId]);

  const myMember = members.find((m) => m.user_id === s.userId);
  const myRole = myMember?.role ?? "member";
  const isOwner = myRole === "owner";
  const isOwnerOrAdmin = myRole === "owner" || myRole === "admin";
  // Only passwords can be shared via the dialog (notes don't have username/password fields to share meaningfully)
  const ownedItems = items.filter((it) => it.ownerId === s.userId && it.type === "password");
  const otherMembers = members.filter((m) => m.user_id !== s.userId);

  async function invite() {
    if (!inviteEmail.trim() || !s.userId) return;
    setInviteBusy(true);
    const { error } = await supabase.from("organization_invites").insert({
      org_id: orgId, email: inviteEmail.toLowerCase().trim(), invited_by: s.userId,
    });
    setInviteBusy(false);
    if (error) { toast.error(error.message); return; }
    toast.success(`Invite sent to ${inviteEmail}`);
    setInviteEmail("");
    load();
  }

  async function revokeInvite(invId: string) {
    const { error } = await supabase.from("organization_invites").delete().eq("id", invId);
    if (error) { toast.error(error.message); return; }
    toast.success("Invite cancelled");
    load();
  }

  async function resendInvite(email: string, invId: string) {
    await revokeInvite(invId);
    if (!s.userId) return;
    const { error } = await supabase.from("organization_invites").insert({
      org_id: orgId, email, invited_by: s.userId,
    });
    if (error) toast.error(error.message); else toast.success("Invite resent");
    load();
  }

  async function changeRole(memberId: string, newRole: OrgRole) {
    const { error } = await supabase.from("organization_members").update({ role: newRole }).eq("id", memberId);
    if (error) toast.error(error.message); else { toast.success("Role updated"); load(); }
  }

  async function removeMember(memberId: string, name: string) {
    const { error } = await supabase.from("organization_members").delete().eq("id", memberId);
    if (error) toast.error(error.message); else { toast.success(`${name} removed`); load(); }
  }

  async function transferOwnership() {
    if (!transferTarget || !org) return;
    const { error: e1 } = await supabase.from("organization_members").update({ role: "owner" }).eq("org_id", orgId).eq("user_id", transferTarget);
    if (e1) { toast.error(e1.message); return; }
    const { error: e2 } = await supabase.from("organization_members").update({ role: "admin" }).eq("id", myMember?.id ?? "");
    const { error: e3 } = await supabase.from("organizations").update({ owner_id: transferTarget }).eq("id", orgId);
    if (e2 || e3) { toast.error("Partial error — please refresh"); return; }
    toast.success("Ownership transferred");
    setTransferOpen(false);
    load();
  }

  async function leaveOrg() {
    if (!myMember) return;
    const { error } = await supabase.from("organization_members").delete().eq("id", myMember.id);
    if (error) { toast.error(error.message); return; }
    toast.success("Left organization");
    nav({ to: "/app/orgs" });
  }

  async function deleteOrg() {
    if (deleteConfirm !== org?.name) return;
    const { error } = await supabase.from("organizations").delete().eq("id", orgId);
    if (error) { toast.error(error.message); return; }
    toast.success("Organization deleted");
    nav({ to: "/app/orgs" });
  }

  async function saveSettings() {
    if (!settingsName.trim()) return;
    setSettingsBusy(true);
    const { error } = await supabase.from("organizations").update({ name: settingsName.trim(), description: settingsDesc || null }).eq("id", orgId);
    setSettingsBusy(false);
    if (error) toast.error(error.message); else { toast.success("Settings saved"); load(); }
  }

  async function revokeSharedItem(sharedId: string, itemId: string) {
    const { error: e1 } = await supabase.from("shared_items").delete().eq("id", sharedId);
    const { error: e2 } = await supabase.from("item_keys").delete().eq("item_id", itemId).neq("user_id", s.userId ?? "");
    if (e1 || e2) toast.error("Revoke failed — check permissions"); else { toast.success("Access revoked"); load(); }
  }

  async function shareToOrg() {
    if (!selectedItem) return;
    try {
      const selectedVaultItem = ownedItems.find((it) => it.id === selectedItem);
      const itemName = selectedVaultItem ? (selectedVaultItem.payload as PasswordPayload).name : undefined;
      const r = await shareItemWithOrg(selectedItem, orgId, selectedMembers.length > 0 ? selectedMembers : undefined, itemName);
      toast.success(`Shared with ${r.shared} member(s)`);
      setShareOpen(false); setSelectedItem(""); setSelectedMembers([]);
      load();
    } catch (e) { toast.error(e instanceof Error ? e.message : "Failed"); }
  }

  function toggleMember(uid: string) {
    setSelectedMembers((prev) => prev.includes(uid) ? prev.filter((x) => x !== uid) : [...prev, uid]);
  }

  function memberLabel(m: Member) {
    return m.profiles?.display_name || m.profiles?.email || m.user_id.slice(0, 8);
  }

  function toggleSharedExpand(id: string) {
    setExpandedSharedId((prev) => (prev === id ? null : id));
  }
  function toggleSharedPw(id: string) {
    setShownPasswords((prev) => ({ ...prev, [id]: !prev[id] }));
  }
  async function copyText(text: string, label: string) {
    await navigator.clipboard.writeText(text);
    toast.success(`${label} copied`);
  }

  if (!org) return <div className="text-muted-foreground animate-pulse">Loading...</div>;

  return (
    <div>
      {/* Header */}
      <Link to="/app/orgs" className="inline-flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeft className="h-4 w-4" /> All organizations
      </Link>

      <div className="mt-4 flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl">{org.name}</h1>
          {org.description && <p className="mt-1 text-sm text-muted-foreground">{org.description}</p>}
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <Badge variant="outline">{members.length} member{members.length !== 1 ? "s" : ""}</Badge>
            <Badge variant="outline">{shared.length} shared item{shared.length !== 1 ? "s" : ""}</Badge>
            {myRole && (
              <Badge variant={ROLE_CONFIG[myRole].variant} className="gap-1">
                {(() => { const Ic = ROLE_CONFIG[myRole].icon; return <Ic className="h-3 w-3" />; })()}
                {ROLE_CONFIG[myRole].label}
              </Badge>
            )}
          </div>
        </div>

        <div className="flex items-center gap-2">
          {isOwnerOrAdmin && (
            <Dialog open={shareOpen} onOpenChange={(o) => { setShareOpen(o); if (!o) { setSelectedItem(""); setSelectedMembers([]); } }}>
              <DialogTrigger asChild>
                <Button size="sm"><Share2 className="h-4 w-4" /> Share password</Button>
              </DialogTrigger>
              <DialogContent className="sm:max-w-md">
                <DialogHeader><DialogTitle>Share password with {org.name}</DialogTitle></DialogHeader>
                <div className="space-y-4">
                  <div>
                    <Label>Item</Label>
                    <Select value={selectedItem} onValueChange={setSelectedItem}>
                      <SelectTrigger><SelectValue placeholder="Pick a vault item" /></SelectTrigger>
                      <SelectContent>
                        {ownedItems.map((it) => (
                          <SelectItem key={it.id} value={it.id}>{(it.payload as PasswordPayload).name}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  {otherMembers.length > 0 && (
                    <div>
                      <div className="mb-2 flex items-center justify-between">
                        <Label>Specific members <span className="text-muted-foreground">(optional)</span></Label>
                        <button className="text-xs text-primary underline" onClick={() => setSelectedMembers(selectedMembers.length === otherMembers.length ? [] : otherMembers.map((m) => m.user_id))}>
                          {selectedMembers.length === otherMembers.length ? "Deselect all" : "Select all"}
                        </button>
                      </div>
                      <div className="max-h-44 overflow-y-auto space-y-2 rounded-lg border border-border p-3">
                        {otherMembers.map((m) => (
                          <label key={m.user_id} className="flex cursor-pointer items-center gap-3">
                            <Checkbox checked={selectedMembers.includes(m.user_id)} onCheckedChange={() => toggleMember(m.user_id)} />
                            <span className="text-sm">{memberLabel(m)}</span>
                          </label>
                        ))}
                      </div>
                    </div>
                  )}
                  <p className="text-xs text-muted-foreground">Leave members unselected to share with everyone.</p>
                </div>
                <DialogFooter><Button onClick={shareToOrg} disabled={!selectedItem}>Share</Button></DialogFooter>
              </DialogContent>
            </Dialog>
          )}

          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button size="sm" variant="outline"><MoreHorizontal className="h-4 w-4" /></Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              {isOwner && (
                <>
                  <DropdownMenuItem onClick={() => setTransferOpen(true)}>
                    <Crown className="h-4 w-4" /> Transfer ownership
                  </DropdownMenuItem>
                  <DropdownMenuSeparator />
                </>
              )}
              {!isOwner && (
                <DropdownMenuItem className="text-destructive" onClick={() => setLeaveOpen(true)}>
                  <LogOut className="h-4 w-4" /> Leave organization
                </DropdownMenuItem>
              )}
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>

      {/* Tabs */}
      <Tabs defaultValue="members" className="mt-8">
        <TabsList>
          <TabsTrigger value="members" className="gap-2"><Users className="h-4 w-4" /> Members</TabsTrigger>
          <TabsTrigger value="shared" className="gap-2"><KeyRound className="h-4 w-4" /> Shared Items</TabsTrigger>
          {isOwnerOrAdmin && <TabsTrigger value="settings" className="gap-2"><Settings className="h-4 w-4" /> Settings</TabsTrigger>}
        </TabsList>

        {/* ── Members Tab ── */}
        <TabsContent value="members" className="mt-6 space-y-6">
          {/* Member list */}
          <div className="rounded-xl border border-border bg-card">
            <div className="border-b border-border px-4 py-3">
              <h3 className="text-sm font-medium">Members ({members.length})</h3>
            </div>
            <div className="divide-y divide-border">
              {members.map((m) => {
                const isSelf = m.user_id === s.userId;
                const cfg = ROLE_CONFIG[m.role];
                const Icon = cfg.icon;
                return (
                  <div key={m.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
                    <div className="flex items-center gap-3">
                      <div className="grid h-8 w-8 place-items-center rounded-full bg-primary/10 text-primary text-xs font-bold">
                        {(m.profiles?.display_name || m.profiles?.email || "?").charAt(0).toUpperCase()}
                      </div>
                      <div>
                        <p className="text-sm font-medium">{memberLabel(m)}{isSelf && <span className="ml-1 text-xs text-muted-foreground">(you)</span>}</p>
                        {m.profiles?.display_name && <p className="text-xs text-muted-foreground">{m.profiles.email}</p>}
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      {isOwnerOrAdmin && !isSelf && m.role !== "owner" ? (
                        <Select
                          value={m.role}
                          onValueChange={(v) => changeRole(m.id, v as OrgRole)}
                        >
                          <SelectTrigger className="h-7 w-28 text-xs">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="admin">Admin</SelectItem>
                            <SelectItem value="member">Member</SelectItem>
                          </SelectContent>
                        </Select>
                      ) : (
                        <Badge variant={cfg.variant} className="gap-1 text-xs">
                          <Icon className="h-3 w-3" /> {cfg.label}
                        </Badge>
                      )}
                      {isOwnerOrAdmin && !isSelf && m.role !== "owner" && (
                        <Button size="icon" variant="ghost" className="h-7 w-7 text-destructive hover:text-destructive"
                          title="Remove member" onClick={() => removeMember(m.id, memberLabel(m))}>
                          <UserMinus className="h-3.5 w-3.5" />
                        </Button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Invite */}
          {isOwnerOrAdmin && (
            <div className="rounded-xl border border-border bg-card p-4">
              <h3 className="flex items-center gap-2 text-sm font-medium"><UserPlus className="h-4 w-4" /> Invite member</h3>
              <div className="mt-3 flex gap-2">
                <Input
                  type="email" value={inviteEmail}
                  onChange={(e) => setInviteEmail(e.target.value)}
                  onKeyDown={(e) => e.key === "Enter" && invite()}
                  placeholder="teammate@example.com"
                />
                <Button onClick={invite} disabled={inviteBusy || !inviteEmail.trim()}>
                  {inviteBusy ? "Sending..." : "Send invite"}
                </Button>
              </div>
              <p className="mt-2 text-xs text-muted-foreground">
                They'll see the invite in their <strong>Organizations</strong> tab when they sign in.
              </p>
            </div>
          )}

          {/* Pending invites */}
          {pendingInvites.length > 0 && (
            <div className="rounded-xl border border-border bg-card">
              <div className="border-b border-border px-4 py-3">
                <h3 className="flex items-center gap-2 text-sm font-medium"><Mail className="h-4 w-4 text-muted-foreground" /> Pending invites ({pendingInvites.length})</h3>
              </div>
              <div className="divide-y divide-border">
                {pendingInvites.map((inv) => (
                  <div key={inv.id} className="flex items-center justify-between px-4 py-3">
                    <div>
                      <p className="text-sm">{inv.email}</p>
                      <p className="text-xs text-muted-foreground">
                        Sent {new Date(inv.created_at).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" })}
                      </p>
                    </div>
                    <div className="flex items-center gap-1">
                      <Button size="sm" variant="ghost" title="Resend" onClick={() => resendInvite(inv.email, inv.id)}>
                        <RefreshCw className="h-3.5 w-3.5" />
                      </Button>
                      <Button size="sm" variant="ghost" title="Cancel invite" className="text-destructive hover:text-destructive" onClick={() => revokeInvite(inv.id)}>
                        <X className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </TabsContent>

        {/* ── Shared Items Tab ── */}
        <TabsContent value="shared" className="mt-6">
          <div className="rounded-xl border border-border bg-card">
            <div className="border-b border-border px-4 py-3 flex items-center justify-between">
              <h3 className="text-sm font-medium">Shared with this org ({shared.length})</h3>
              {isOwnerOrAdmin && (
                <Button size="sm" variant="outline" onClick={() => setShareOpen(true)}>
                  <Share2 className="h-4 w-4" /> Share item
                </Button>
              )}
            </div>
            {shared.length === 0 ? (
              <div className="px-4 py-10 text-center text-sm text-muted-foreground">
                Nothing shared yet. Use "Share password" to share vault items with this org.
              </div>
            ) : (
              <div className="divide-y divide-border">
                {shared.map((sh) => {
                  const it = items.find((i) => i.id === sh.item_id);
                  const canRevoke = it?.ownerId === s.userId;
                  const isExpanded = expandedSharedId === sh.id;
                  const showPw = shownPasswords[sh.id] ?? false;
                  const pwPayload = it?.type === "password" ? (it.payload as PasswordPayload) : null;
                  const notePayload = it?.type === "note" ? (it.payload as NotePayload) : null;
                  const displayName = it
                    ? (pwPayload?.name ?? notePayload?.name)
                    : (sh.item_name ?? undefined);

                  return (
                    <div key={sh.id}>
                      {/* ── Header row ── */}
                      <div className="flex items-center justify-between px-4 py-3">
                        <div className="flex items-center gap-3">
                          <div className="grid h-8 w-8 place-items-center rounded-lg bg-primary/10 text-primary">
                            {it?.type === "note" ? <StickyNote className="h-4 w-4" /> : <KeyRound className="h-4 w-4" />}
                          </div>
                          <div>
                            <p className="text-sm font-medium">
                              {displayName ?? <span className="italic text-muted-foreground">Encrypted item</span>}
                            </p>
                            <p className="text-xs text-muted-foreground">
                              {sh.shared_by === s.userId ? "Shared by you" : "Shared by a member"} ·{" "}
                              {new Date(sh.shared_at).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" })}
                            </p>
                          </div>
                        </div>
                        <div className="flex items-center gap-1">
                          {it && (
                            <Button size="sm" variant="ghost" title={isExpanded ? "Collapse" : "View details"}
                              onClick={() => toggleSharedExpand(sh.id)}>
                              {isExpanded ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
                            </Button>
                          )}
                          {canRevoke && (
                            <Button size="sm" variant="ghost" className="text-destructive hover:text-destructive"
                              title="Revoke access" onClick={() => revokeSharedItem(sh.id, sh.item_id)}>
                              <ShieldAlert className="h-4 w-4" />
                            </Button>
                          )}
                        </div>
                      </div>

                      {/* ── Expanded: password details ── */}
                      {isExpanded && pwPayload && (
                        <div className="border-t border-border bg-muted/30 px-4 py-3 space-y-2.5">
                          {pwPayload.url && (
                            <div className="flex items-center gap-2 text-sm">
                              <span className="w-20 shrink-0 text-xs text-muted-foreground">URL</span>
                              <span className="min-w-0 flex-1 truncate font-mono text-xs">{pwPayload.url}</span>
                              <a href={pwPayload.url} target="_blank" rel="noopener noreferrer"
                                className="shrink-0 text-muted-foreground hover:text-primary">
                                <ExternalLink className="h-3.5 w-3.5" />
                              </a>
                              <button className="shrink-0 text-muted-foreground hover:text-primary"
                                onClick={() => copyText(pwPayload.url!, "URL")}>
                                <Copy className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          )}
                          <div className="flex items-center gap-2 text-sm">
                            <span className="w-20 shrink-0 text-xs text-muted-foreground">Username</span>
                            <span className="min-w-0 flex-1 truncate font-mono text-xs">{pwPayload.username}</span>
                            <button className="shrink-0 text-muted-foreground hover:text-primary"
                              onClick={() => copyText(pwPayload.username, "Username")}>
                              <Copy className="h-3.5 w-3.5" />
                            </button>
                          </div>
                          <div className="flex items-center gap-2 text-sm">
                            <span className="w-20 shrink-0 text-xs text-muted-foreground">Password</span>
                            <span className="min-w-0 flex-1 font-mono text-xs tracking-widest">
                              {showPw ? pwPayload.password : "••••••••••••"}
                            </span>
                            <button className="shrink-0 text-muted-foreground hover:text-primary"
                              onClick={() => toggleSharedPw(sh.id)}>
                              {showPw ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                            </button>
                            <button className="shrink-0 text-muted-foreground hover:text-primary"
                              onClick={() => copyText(pwPayload.password, "Password")}>
                              <Copy className="h-3.5 w-3.5" />
                            </button>
                          </div>
                          {pwPayload.notes && (
                            <div className="pt-1">
                              <p className="text-xs text-muted-foreground">Notes</p>
                              <p className="mt-1 whitespace-pre-wrap text-xs">{pwPayload.notes}</p>
                            </div>
                          )}
                        </div>
                      )}

                      {/* ── Expanded: note content ── */}
                      {isExpanded && notePayload && (
                        <div className="border-t border-border bg-muted/30 px-4 py-3">
                          <div className="flex items-start justify-between gap-2">
                            <p className="whitespace-pre-wrap text-sm">{notePayload.content}</p>
                            <button className="shrink-0 text-muted-foreground hover:text-primary"
                              onClick={() => copyText(notePayload.content, "Note")}>
                              <Copy className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </TabsContent>

        {/* ── Settings Tab ── */}
        {isOwnerOrAdmin && (
          <TabsContent value="settings" className="mt-6 space-y-6">
            <div className="rounded-xl border border-border bg-card p-4">
              <h3 className="text-sm font-medium">Organization details</h3>
              <div className="mt-4 space-y-4">
                <div><Label>Name</Label><Input value={settingsName} onChange={(e) => setSettingsName(e.target.value)} /></div>
                <div><Label>Description <span className="text-xs text-muted-foreground">(optional)</span></Label>
                  <Textarea value={settingsDesc} onChange={(e) => setSettingsDesc(e.target.value)} placeholder="What this organization is for..." rows={2} />
                </div>
                <Button onClick={saveSettings} disabled={settingsBusy || !settingsName.trim()}>
                  {settingsBusy ? "Saving..." : "Save changes"}
                </Button>
              </div>
            </div>

            {isOwner && (
              <div className="rounded-xl border border-destructive/40 bg-destructive/5 p-4">
                <h3 className="flex items-center gap-2 text-sm font-medium text-destructive">
                  <AlertTriangle className="h-4 w-4" /> Danger zone
                </h3>
                <div className="mt-4 space-y-3">
                  <div className="flex items-center justify-between gap-4 rounded-lg border border-destructive/30 bg-background p-3">
                    <div>
                      <p className="text-sm font-medium">Delete organization</p>
                      <p className="text-xs text-muted-foreground">Permanently removes the org, all memberships, and shared item pointers. This cannot be undone.</p>
                    </div>
                    <Dialog>
                      <DialogTrigger asChild>
                        <Button size="sm" variant="destructive"><Trash2 className="h-4 w-4" /> Delete</Button>
                      </DialogTrigger>
                      <DialogContent>
                        <DialogHeader><DialogTitle>Delete "{org.name}"?</DialogTitle></DialogHeader>
                        <p className="text-sm text-muted-foreground">This action is permanent and cannot be undone. All members will lose access to shared items.</p>
                        <div className="mt-2">
                          <Label>Type <strong>{org.name}</strong> to confirm</Label>
                          <Input value={deleteConfirm} onChange={(e) => setDeleteConfirm(e.target.value)} placeholder={org.name} className="mt-1" />
                        </div>
                        <DialogFooter>
                          <Button variant="destructive" disabled={deleteConfirm !== org.name} onClick={deleteOrg}>
                            Permanently delete
                          </Button>
                        </DialogFooter>
                      </DialogContent>
                    </Dialog>
                  </div>
                </div>
              </div>
            )}
          </TabsContent>
        )}
      </Tabs>

      {/* Transfer ownership dialog */}
      <Dialog open={transferOpen} onOpenChange={setTransferOpen}>
        <DialogContent>
          <DialogHeader><DialogTitle>Transfer ownership</DialogTitle></DialogHeader>
          <p className="text-sm text-muted-foreground">You will become an admin. The new owner gains full control.</p>
          <div>
            <Label>New owner</Label>
            <Select value={transferTarget} onValueChange={setTransferTarget}>
              <SelectTrigger><SelectValue placeholder="Select a member" /></SelectTrigger>
              <SelectContent>
                {otherMembers.map((m) => (
                  <SelectItem key={m.user_id} value={m.user_id}>{memberLabel(m)}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <DialogFooter>
            <Button variant="destructive" disabled={!transferTarget} onClick={transferOwnership}>
              <Crown className="h-4 w-4" /> Transfer ownership
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Leave org dialog */}
      <Dialog open={leaveOpen} onOpenChange={setLeaveOpen}>
        <DialogContent>
          <DialogHeader><DialogTitle>Leave "{org.name}"?</DialogTitle></DialogHeader>
          <p className="text-sm text-muted-foreground">You'll lose access to all items shared with you through this org. You can be re-invited later.</p>
          <DialogFooter>
            <Button variant="outline" onClick={() => setLeaveOpen(false)}>Cancel</Button>
            <Button variant="destructive" onClick={leaveOrg}><LogOut className="h-4 w-4" /> Leave organization</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
