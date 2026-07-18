import { createFileRoute, Link, Outlet, useLocation, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { KeyRound, Lock, Shield, Sparkles, StickyNote, LogOut, Users } from "lucide-react";
import { sessionStore, useSession } from "@/lib/session-store";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Toaster } from "sonner";
import { PasswordCapture } from "@/components/PasswordCapture";

export const Route = createFileRoute("/app")({
  head: () => ({ meta: [{ title: "Vault — NCPL Pass" }] }),
  component: AppLayout,
});

function AppLayout() {
  const s = useSession();
  const nav = useNavigate();
  if (s.status === "checking") return <CenterMsg>Loading...</CenterMsg>;
  if (s.status === "signed-out") { if (typeof window !== "undefined") nav({ to: "/login" }); return null; }
  if (s.status === "needs-unlock") return <UnlockScreen email={s.email} />;
  return (
    <>
      <Toaster richColors position="bottom-right" />
      <PasswordCapture />
      <VaultShell />
    </>
  );
}

function CenterMsg({ children }: { children: React.ReactNode }) {
  return <div className="grid min-h-screen place-items-center text-muted-foreground">{children}</div>;
}

function UnlockScreen({ email }: { email: string | null }) {
  const s = useSession();
  const [pw, setPw] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true); setErr(null);
    const r = await sessionStore.unlockWithPassword(pw);
    setBusy(false);
    if (!r.ok) { setErr(r.error || "Unlock failed"); setPw(""); }
  }
  const attemptsLeft = s.attemptsLeft;
  return (
    <div className="grid min-h-screen place-items-center px-6 py-16">
      <div className="mx-auto w-full max-w-md rounded-2xl border border-border bg-card p-8 shadow-elegant">
        <div className="flex items-center gap-3">
          <span className="grid h-10 w-10 place-items-center rounded-lg bg-vault text-primary-foreground"><Shield className="h-5 w-5" /></span>
          <div><p className="font-display text-lg leading-none">NCPL Pass</p><p className="text-xs text-muted-foreground">{email}</p></div>
        </div>
        <h1 className="mt-6 font-display text-2xl flex items-center gap-2"><Lock className="h-5 w-5 text-primary" /> Unlock vault</h1>
        <p className="mt-1 text-sm text-muted-foreground">Enter your master password to derive the encryption key on this device.</p>
        <form onSubmit={submit} className="mt-6 space-y-4">
          <div><Label>Master password</Label><Input type="password" autoFocus value={pw} onChange={(e) => setPw(e.target.value)} /></div>
          {err && <p className="text-sm text-destructive">{err}</p>}
          {attemptsLeft !== null && attemptsLeft <= 2 && (
            <p className="text-xs text-amber-600 dark:text-amber-400">
              Warning: {attemptsLeft} attempt{attemptsLeft === 1 ? "" : "s"} remaining before sign-out.
            </p>
          )}
          <Button type="submit" className="w-full" disabled={busy}>{busy ? "Decrypting..." : "Unlock"}</Button>
          <button type="button" onClick={() => supabase.auth.signOut()} className="block w-full text-center text-xs text-muted-foreground hover:text-destructive">
            Sign out
          </button>
        </form>
      </div>
    </div>
  );
}

const NAV: ReadonlyArray<{ to: "/app" | "/app/notes" | "/app/generator" | "/app/orgs"; label: string; icon: typeof KeyRound; exact?: boolean }> = [
  { to: "/app", label: "Passwords", icon: KeyRound, exact: true },
  { to: "/app/notes", label: "Secure notes", icon: StickyNote },
  { to: "/app/generator", label: "Generator", icon: Sparkles },
  { to: "/app/orgs", label: "Organizations", icon: Users },
];

function VaultShell() {
  const loc = useLocation();
  return (
    <div className="min-h-screen md:grid md:grid-cols-[260px_1fr]">
      <aside className="bg-sidebar text-sidebar-foreground md:min-h-screen">
        <div className="flex items-center gap-2 px-6 py-6">
          <span className="grid h-8 w-8 place-items-center rounded-md bg-gold text-gold-foreground"><Shield className="h-4 w-4" /></span>
          <span className="font-display text-lg">NCPL <span className="text-gradient-gold">Pass</span></span>
        </div>
        <nav className="space-y-1 px-3">
          {NAV.map(({ to, label, icon: Icon, exact }) => {
            const active = exact ? loc.pathname === to : loc.pathname.startsWith(to);
            return (
              <Link key={to} to={to}
                className={`flex items-center gap-3 rounded-md px-3 py-2 text-sm transition-colors ${active ? "bg-sidebar-accent text-sidebar-accent-foreground" : "text-sidebar-foreground/80 hover:bg-sidebar-accent/60 hover:text-sidebar-foreground"}`}>
                <Icon className="h-4 w-4" /> {label}
              </Link>
            );
          })}
        </nav>
        <div className="mt-auto px-3 py-6 space-y-1">
          <button onClick={() => sessionStore.lock()} className="flex w-full items-center gap-3 rounded-md px-3 py-2 text-sm text-sidebar-foreground/80 hover:bg-sidebar-accent/60">
            <Lock className="h-4 w-4" /> Lock vault
          </button>
          <button onClick={() => supabase.auth.signOut()} className="flex w-full items-center gap-3 rounded-md px-3 py-2 text-sm text-sidebar-foreground/80 hover:bg-sidebar-accent/60">
            <LogOut className="h-4 w-4" /> Sign out
          </button>
        </div>
      </aside>
      <main className="px-6 py-10 md:px-10"><Outlet /></main>
    </div>
  );
}
