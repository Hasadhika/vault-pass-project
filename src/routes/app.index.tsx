import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { Copy, Eye, EyeOff, KeyRound, Pencil, Plus, Search, Share2, Trash2, Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Checkbox } from "@/components/ui/checkbox";
import { generatePassword } from "@/lib/password-gen";
import { useInvalidateVault, useVaultItems } from "@/lib/use-vault";
import { createItem, deleteItem, updateItem, shareItemWithUser, shareItemWithOrg, type PasswordPayload } from "@/lib/cloud-vault";
import { useSession } from "@/lib/session-store";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";

export const Route = createFileRoute("/app/")({ component: PasswordsPage });

interface InitialValues { name?: string; url?: string; username?: string; password?: string }

function PasswordsPage() {
  const { data = [], isLoading } = useVaultItems("password");
  const s = useSession();
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [initial, setInitial] = useState<InitialValues>({});
  const [shareId, setShareId] = useState<string | null>(null);
  const [editItem, setEditItem] = useState<{ id: string; payload: PasswordPayload } | null>(null);
  const invalidate = useInvalidateVault();

  const ownedItems = useMemo(() => data.filter((i) => i.ownerId === s.userId), [data, s.userId]);
  const sharedItems = useMemo(() => data.filter((i) => i.ownerId !== s.userId), [data, s.userId]);

  const filtered = useMemo(() => {
    const q = query.toLowerCase();
    return ownedItems.filter((i) => {
      const p = i.payload as PasswordPayload;
      return (p.name || "").toLowerCase().includes(q) || (p.username || "").toLowerCase().includes(q);
    });
  }, [ownedItems, query]);

  const filteredShared = useMemo(() => {
    const q = query.toLowerCase();
    return sharedItems.filter((i) => {
      const p = i.payload as PasswordPayload;
      return (p.name || "").toLowerCase().includes(q) || (p.username || "").toLowerCase().includes(q);
    });
  }, [sharedItems, query]);

  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl">Passwords</h1>
          <p className="text-sm text-muted-foreground">{ownedItems.length} encrypted logins</p>
        </div>
        <Dialog open={open} onOpenChange={(o) => { setOpen(o); if (!o) setInitial({}); }}>
          <DialogTrigger asChild><Button className="shadow-elegant"><Plus className="h-4 w-4" /> Add login</Button></DialogTrigger>
          <AddPasswordDialog initial={initial} onDone={async () => { setOpen(false); setInitial({}); await invalidate(); }} />
        </Dialog>
      </div>
      <div className="relative mt-6 max-w-md">
        <Search className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
        <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search vault" className="pl-9" />
      </div>
      <div className="mt-8 grid gap-3">
        {isLoading && <p className="text-sm text-muted-foreground">Decrypting...</p>}
        {!isLoading && filtered.length === 0 && ownedItems.length === 0 && (
          <div className="rounded-xl border border-dashed border-border bg-card/40 p-10 text-center">
            <div className="mx-auto grid h-12 w-12 place-items-center rounded-lg bg-primary/10 text-primary"><KeyRound className="h-6 w-6" /></div>
            <h2 className="mt-4 font-display text-xl">Your vault is empty</h2>
            <p className="mt-1 text-sm text-muted-foreground">Add your first login to get started.</p>
          </div>
        )}
        {filtered.map((item) => (
          <PasswordRow
            key={item.id}
            id={item.id}
            payload={item.payload as PasswordPayload}
            isOwner
            onShare={() => setShareId(item.id)}
            onEdit={() => setEditItem({ id: item.id, payload: item.payload as PasswordPayload })}
            onDelete={async () => { try { await deleteItem(item.id); await invalidate(); toast.success("Deleted"); } catch (e) { toast.error(e instanceof Error ? e.message : "Delete failed"); } }}
          />
        ))}
      </div>

      {filteredShared.length > 0 && (
        <div className="mt-10">
          <h2 className="flex items-center gap-2 text-sm font-medium uppercase tracking-wider text-muted-foreground">
            <Users className="h-4 w-4" /> Shared with me
          </h2>
          <div className="mt-3 grid gap-3">
            {filteredShared.map((item) => (
              <PasswordRow
                key={item.id}
                id={item.id}
                payload={item.payload as PasswordPayload}
                isOwner={false}
                onShare={() => {}}
                onEdit={() => {}}
                onDelete={async () => { try { await deleteItem(item.id); await invalidate(); toast.success("Deleted"); } catch (e) { toast.error(e instanceof Error ? e.message : "Delete failed"); } }}
              />
            ))}
          </div>
        </div>
      )}

      {shareId && (
        <SharePasswordDialog
          itemId={shareId}
          onClose={() => setShareId(null)}
        />
      )}

      {editItem && (
        <EditPasswordDialog
          itemId={editItem.id}
          current={editItem.payload}
          onDone={async () => { setEditItem(null); await invalidate(); }}
          onClose={() => setEditItem(null)}
        />
      )}
    </div>
  );
}

function PasswordRow({
  id, payload, isOwner, onShare, onEdit, onDelete,
}: {
  id: string;
  payload: PasswordPayload;
  isOwner: boolean;
  onShare: () => void;
  onEdit: () => void;
  onDelete: () => void;
}) {
  const [show, setShow] = useState(false);
  return (
    <div className="flex flex-wrap items-center gap-4 rounded-xl border border-border bg-card p-4 transition-shadow hover:shadow-elegant" data-id={id}>
      <div className="grid h-10 w-10 place-items-center rounded-lg bg-primary/10 text-primary"><KeyRound className="h-5 w-5" /></div>
      <div className="min-w-0 flex-1">
        <p className="truncate font-medium">{payload.name}</p>
        <p className="truncate text-sm text-muted-foreground">{payload.username}</p>
      </div>
      <code className="rounded-md bg-muted px-3 py-1 font-mono text-sm">{show ? payload.password : "•".repeat(Math.min(12, payload.password.length || 8))}</code>
      <div className="flex items-center gap-1">
        <Button size="icon" variant="ghost" onClick={() => setShow((s) => !s)}>{show ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}</Button>
        <Button size="icon" variant="ghost" onClick={() => { navigator.clipboard.writeText(payload.password); toast.success("Copied"); }}><Copy className="h-4 w-4" /></Button>
        {isOwner && (
          <>
            <Button size="icon" variant="ghost" title="Edit" onClick={onEdit}><Pencil className="h-4 w-4" /></Button>
            <Button size="icon" variant="ghost" title="Share" onClick={onShare}><Share2 className="h-4 w-4" /></Button>
          </>
        )}
        <Button size="icon" variant="ghost" onClick={onDelete}><Trash2 className="h-4 w-4" /></Button>
      </div>
    </div>
  );
}

function EditPasswordDialog({ itemId, current, onDone, onClose }: {
  itemId: string;
  current: PasswordPayload;
  onDone: () => void;
  onClose: () => void;
}) {
  const [name, setName] = useState(current.name);
  const [url, setUrl] = useState(current.url ?? "");
  const [username, setUsername] = useState(current.username);
  const [password, setPassword] = useState(current.password);
  const [notes, setNotes] = useState(current.notes ?? "");
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);

  async function save() {
    if (!name || !username || !password) return;
    setBusy(true);
    try {
      await updateItem(itemId, { name, url, username, password, notes });
      toast.success("Login updated");
      onDone();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Update failed");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open onOpenChange={(o) => { if (!o) onClose(); }}>
      <DialogContent>
        <DialogHeader><DialogTitle>Edit login</DialogTitle></DialogHeader>
        <div className="grid gap-4">
          <div><Label>Name</Label><Input value={name} onChange={(e) => setName(e.target.value)} placeholder="GitHub" /></div>
          <div><Label>Website</Label><Input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://github.com" /></div>
          <div><Label>Username / Email</Label><Input value={username} onChange={(e) => setUsername(e.target.value)} /></div>
          <div>
            <Label>Password</Label>
            <div className="flex gap-2">
              <div className="relative flex-1">
                <Input
                  type={show ? "text" : "password"}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="font-mono pr-10"
                />
                <button
                  type="button"
                  onClick={() => setShow((s) => !s)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                >
                  {show ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
              <Button type="button" variant="outline" onClick={() => setPassword(generatePassword({ length: 18, upper: true, lower: true, digits: true, symbols: true }))}>Regenerate</Button>
            </div>
          </div>
          <div><Label>Notes</Label><Textarea value={notes} onChange={(e) => setNotes(e.target.value)} /></div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button onClick={save} disabled={busy || !name || !username || !password}>{busy ? "Saving..." : "Save changes"}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

interface Org { id: string; name: string }
interface OrgMember { user_id: string; profiles?: { email: string | null; display_name: string | null } | null }

function SharePasswordDialog({ itemId, onClose }: { itemId: string; onClose: () => void }) {
  const [tab, setTab] = useState("person");
  const [email, setEmail] = useState("");
  const [orgs, setOrgs] = useState<Org[]>([]);
  const [orgId, setOrgId] = useState("");
  const [members, setMembers] = useState<OrgMember[]>([]);
  const [selected, setSelected] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const s = useSession();

  useEffect(() => {
    if (s.status !== "unlocked" || !s.userId) return;
    supabase
      .from("organization_members")
      .select("org_id, organizations(id, name)")
      .eq("user_id", s.userId)
      .then(({ data }) => {
        const list: Org[] = [];
        for (const row of data ?? []) {
          const o = (row as unknown as { organizations: Org | null }).organizations;
          if (o) list.push(o);
        }
        setOrgs(list);
      });
  }, [s.status, s.userId]);

  useEffect(() => {
    if (!orgId) { setMembers([]); setSelected([]); return; }
    supabase
      .from("organization_members")
      .select("user_id")
      .eq("org_id", orgId)
      .neq("user_id", s.userId ?? "")
      .then(async ({ data }) => {
        const rows = (data ?? []) as { user_id: string }[];
        const ids = rows.map((r) => r.user_id);
        if (!ids.length) { setMembers([]); return; }
        const { data: profs } = await supabase.from("profiles").select("id,email,display_name").in("id", ids);
        const map = new Map((profs ?? []).map((p) => [p.id, p]));
        setMembers(rows.map((r) => ({ user_id: r.user_id, profiles: map.get(r.user_id) ? { email: map.get(r.user_id)!.email, display_name: map.get(r.user_id)!.display_name } : null })));
        setSelected([]);
      });
  }, [orgId, s.userId]);

  async function sharePerson() {
    if (!email) return;
    setBusy(true);
    try {
      await shareItemWithUser(itemId, email);
      toast.success(`Shared with ${email}`);
      onClose();
    } catch (e) { toast.error(e instanceof Error ? e.message : "Failed"); }
    finally { setBusy(false); }
  }

  async function shareOrg() {
    if (!orgId) return;
    setBusy(true);
    try {
      const r = await shareItemWithOrg(itemId, orgId, selected.length > 0 ? selected : undefined);
      toast.success(`Shared with ${r.shared} member(s)`);
      onClose();
    } catch (e) { toast.error(e instanceof Error ? e.message : "Failed"); }
    finally { setBusy(false); }
  }

  function toggleMember(uid: string) {
    setSelected((prev) => prev.includes(uid) ? prev.filter((x) => x !== uid) : [...prev, uid]);
  }

  return (
    <Dialog open onOpenChange={(o) => { if (!o) onClose(); }}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader><DialogTitle>Share password</DialogTitle></DialogHeader>
        <Tabs value={tab} onValueChange={setTab}>
          <TabsList className="w-full">
            <TabsTrigger value="person" className="flex-1">Share with person</TabsTrigger>
            <TabsTrigger value="org" className="flex-1">Share via org</TabsTrigger>
          </TabsList>

          <TabsContent value="person" className="mt-4 space-y-4">
            <div>
              <Label>Recipient email</Label>
              <Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="colleague@example.com" />
              <p className="mt-1 text-xs text-muted-foreground">They must already have an account with their vault unlocked at least once.</p>
            </div>
            <DialogFooter>
              <Button onClick={sharePerson} disabled={busy || !email}>{busy ? "Sharing..." : "Share"}</Button>
            </DialogFooter>
          </TabsContent>

          <TabsContent value="org" className="mt-4 space-y-4">
            <div>
              <Label>Organization</Label>
              <Select value={orgId} onValueChange={(v) => { setOrgId(v); }}>
                <SelectTrigger><SelectValue placeholder="Select organization" /></SelectTrigger>
                <SelectContent>
                  {orgs.map((o) => <SelectItem key={o.id} value={o.id}>{o.name}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            {members.length > 0 && (
              <div>
                <div className="mb-2 flex items-center justify-between">
                  <Label>Members (optional — leave unselected to share with all)</Label>
                  <button
                    className="text-xs text-primary underline"
                    onClick={() => setSelected(selected.length === members.length ? [] : members.map((m) => m.user_id))}
                  >
                    {selected.length === members.length ? "Deselect all" : "Select all"}
                  </button>
                </div>
                <div className="max-h-48 overflow-y-auto space-y-2 rounded-lg border border-border p-3">
                  {members.map((m) => (
                    <label key={m.user_id} className="flex cursor-pointer items-center gap-3">
                      <Checkbox
                        checked={selected.includes(m.user_id)}
                        onCheckedChange={() => toggleMember(m.user_id)}
                      />
                      <span className="text-sm">{m.profiles?.display_name || m.profiles?.email || m.user_id.slice(0, 8)}</span>
                    </label>
                  ))}
                </div>
              </div>
            )}
            <p className="text-xs text-muted-foreground">The item key is re-wrapped for each member's public key. New members won't auto-receive it.</p>
            <DialogFooter>
              <Button onClick={shareOrg} disabled={busy || !orgId}>{busy ? "Sharing..." : "Share"}</Button>
            </DialogFooter>
          </TabsContent>
        </Tabs>
      </DialogContent>
    </Dialog>
  );
}

function AddPasswordDialog({ initial, onDone }: { initial: InitialValues; onDone: () => void }) {
  const [name, setName] = useState(initial.name ?? "");
  const [url, setUrl] = useState(initial.url ?? "");
  const [username, setUsername] = useState(initial.username ?? "");
  const [password, setPassword] = useState(initial.password ?? generatePassword({ length: 18, upper: true, lower: true, digits: true, symbols: true }));
  const [notes, setNotes] = useState("");
  const [busy, setBusy] = useState(false);
  async function save() {
    if (!name || !username || !password) return;
    setBusy(true);
    try { await createItem("password", { name, url, username, password, notes }); toast.success("Saved to vault"); onDone(); }
    catch (e) { toast.error(e instanceof Error ? e.message : "Failed"); }
    finally { setBusy(false); }
  }
  return (
    <DialogContent>
      <DialogHeader><DialogTitle>New login</DialogTitle></DialogHeader>
      <div className="grid gap-4">
        <div><Label>Name</Label><Input value={name} onChange={(e) => setName(e.target.value)} placeholder="GitHub" /></div>
        <div><Label>Website</Label><Input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://github.com" /></div>
        <div><Label>Username / Email</Label><Input value={username} onChange={(e) => setUsername(e.target.value)} /></div>
        <div>
          <Label>Password</Label>
          <div className="flex gap-2">
            <Input value={password} onChange={(e) => setPassword(e.target.value)} className="font-mono" />
            <Button type="button" variant="outline" onClick={() => setPassword(generatePassword({ length: 18, upper: true, lower: true, digits: true, symbols: true }))}>Regenerate</Button>
          </div>
        </div>
        <div><Label>Notes</Label><Textarea value={notes} onChange={(e) => setNotes(e.target.value)} /></div>
      </div>
      <DialogFooter><Button onClick={save} disabled={busy}>{busy ? "Encrypting..." : "Save to vault"}</Button></DialogFooter>
    </DialogContent>
  );
}
