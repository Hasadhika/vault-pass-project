import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { Plus, StickyNote, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { useInvalidateVault, useVaultItems } from "@/lib/use-vault";
import { createItem, deleteItem, type NotePayload } from "@/lib/cloud-vault";
import { toast } from "sonner";

export const Route = createFileRoute("/app/notes")({ component: NotesPage });

function NotesPage() {
  const { data = [] } = useVaultItems("note");
  const [open, setOpen] = useState(false);
  const invalidate = useInvalidateVault();
  return (
    <div>
      <div className="flex items-end justify-between gap-4">
        <div><h1 className="font-display text-3xl">Secure notes</h1><p className="text-sm text-muted-foreground">{data.length} notes</p></div>
        <Dialog open={open} onOpenChange={setOpen}>
          <DialogTrigger asChild><Button><Plus className="h-4 w-4" /> New note</Button></DialogTrigger>
          <AddNoteDialog onDone={async () => { setOpen(false); await invalidate(); }} />
        </Dialog>
      </div>
      <div className="mt-8 grid gap-3 md:grid-cols-2">
        {data.map((it) => {
          const p = it.payload as NotePayload;
          return (
            <div key={it.id} className="rounded-xl border border-border bg-card p-5">
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-2"><StickyNote className="h-4 w-4 text-primary" /><h3 className="font-medium">{p.name}</h3></div>
                <Button size="icon" variant="ghost" onClick={async () => { await deleteItem(it.id); await invalidate(); }}><Trash2 className="h-4 w-4" /></Button>
              </div>
              <p className="mt-3 whitespace-pre-wrap text-sm text-muted-foreground">{p.content}</p>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function AddNoteDialog({ onDone }: { onDone: () => void }) {
  const [name, setName] = useState("");
  const [content, setContent] = useState("");
  const [busy, setBusy] = useState(false);
  async function save() {
    if (!name) return;
    setBusy(true);
    try { await createItem("note", { name, content }); toast.success("Saved"); onDone(); }
    catch (e) { toast.error(e instanceof Error ? e.message : "Failed"); }
    finally { setBusy(false); }
  }
  return (
    <DialogContent>
      <DialogHeader><DialogTitle>New note</DialogTitle></DialogHeader>
      <div className="grid gap-4">
        <div><Label>Title</Label><Input value={name} onChange={(e) => setName(e.target.value)} /></div>
        <div><Label>Content</Label><Textarea rows={6} value={content} onChange={(e) => setContent(e.target.value)} /></div>
      </div>
      <DialogFooter><Button onClick={save} disabled={busy}>{busy ? "Encrypting..." : "Save"}</Button></DialogFooter>
    </DialogContent>
  );
}
