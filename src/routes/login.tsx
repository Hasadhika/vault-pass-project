import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { Shield } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { supabase } from "@/integrations/supabase/client";

export const Route = createFileRoute("/login")({
  head: () => ({ meta: [{ title: "Sign in — NCPL Pass" }] }),
  component: LoginPage,
});

function LoginPage() {
  const nav = useNavigate();
  const [mode, setMode] = useState<"signin" | "signup">("signin");
  const [email, setEmail] = useState("");
  const [pw, setPw] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setErr(null);
    try {
      if (mode === "signup") {
        const { error } = await supabase.auth.signUp({
          email,
          password: pw,
          options: { emailRedirectTo: `${window.location.origin}/app` },
        });
        if (error) throw error;
        setErr("Check your email to confirm your account, then sign in.");
        setBusy(false);
        return;
      } else {
        const { error } = await supabase.auth.signInWithPassword({ email, password: pw });
        if (error) throw error;
      }
      nav({ to: "/app" });
    } catch (e2) {
      const msg = e2 instanceof Error ? e2.message : String(e2);
      if (msg.toLowerCase().includes("failed to fetch") || msg.toLowerCase().includes("networkerror")) {
        setErr("Cannot reach the server. Your Supabase project may be paused — go to supabase.com → your project → Restore, then try again.");
      } else {
        setErr(msg);
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="grid min-h-screen place-items-center px-6 py-16">
      <div className="mx-auto w-full max-w-md rounded-2xl border border-border bg-card p-8 shadow-elegant">
        <div className="flex items-center gap-3">
          <span className="grid h-10 w-10 place-items-center rounded-lg bg-vault text-primary-foreground">
            <Shield className="h-5 w-5" />
          </span>
          <div>
            <p className="font-display text-lg leading-none">NCPL Pass</p>
            <p className="text-xs text-muted-foreground">Zero-knowledge vault</p>
          </div>
        </div>

        <h1 className="mt-6 font-display text-2xl">
          {mode === "signup" ? "Create your account" : "Welcome back"}
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Your password is also your <strong>master password</strong>. It decrypts your vault on
          this device. If you lose it, your data cannot be recovered.
        </p>

        <form onSubmit={submit} className="mt-6 space-y-4">
          <div>
            <Label>Email</Label>
            <Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
          </div>
          <div>
            <Label>Master password</Label>
            <Input
              type="password"
              value={pw}
              onChange={(e) => setPw(e.target.value)}
              required
              minLength={8}
            />
          </div>
          {err && (
            <p
              className={`text-sm ${err.startsWith("Check") ? "text-primary" : "text-destructive"}`}
            >
              {err}
            </p>
          )}
          <Button type="submit" className="w-full" disabled={busy}>
            {busy ? "Working..." : mode === "signup" ? "Create account" : "Sign in"}
          </Button>
        </form>

        <p className="mt-6 text-center text-sm text-muted-foreground">
          {mode === "signup" ? "Have an account?" : "New here?"}{" "}
          <button
            className="text-primary underline"
            onClick={() => { setMode(mode === "signup" ? "signin" : "signup"); setErr(null); }}
          >
            {mode === "signup" ? "Sign in" : "Create one"}
          </button>
        </p>
      </div>
    </div>
  );
}
