import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowRight, Check, KeyRound, Lock, ShieldCheck, Sparkles, StickyNote, Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import { SiteHeader } from "@/components/SiteHeader";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "NCPL Pass — Zero-knowledge password manager" },
      { name: "description", content: "Zero-knowledge encrypted vault with team sharing. Only you can unlock your data." },
      { property: "og:title", content: "NCPL Pass — Zero-knowledge password manager" },
      { property: "og:description", content: "Encrypted vault, password generator, and zero-knowledge team sharing via organizations." },
    ],
  }),
  component: Landing,
});

function Landing() {
  return (
    <div className="min-h-screen">
      <SiteHeader />
      <section className="mx-auto max-w-6xl px-6 pt-20 pb-24 md:pt-28 md:pb-32">
        <div className="grid items-center gap-14 md:grid-cols-2">
          <div>
            <span className="inline-flex items-center gap-2 rounded-full border border-border bg-card/60 px-3 py-1 text-xs uppercase tracking-wider text-muted-foreground">
              <Sparkles className="h-3 w-3 text-gold" /> Zero-knowledge
            </span>
            <h1 className="mt-6 font-display text-5xl leading-[1.05] md:text-6xl">
              The vault built for <span className="text-gradient-gold">people who guard the keys.</span>
            </h1>
            <p className="mt-6 max-w-xl text-lg text-muted-foreground">
              NCPL Pass stores your passwords and notes behind a master password only you know.
              Encryption happens on your device — we couldn't read your vault if we tried.
            </p>
            <div className="mt-8 flex flex-wrap items-center gap-3">
              <Button asChild size="lg" className="shadow-elegant">
                <Link to="/login">Create your vault <ArrowRight className="h-4 w-4" /></Link>
              </Button>
              <Button asChild size="lg" variant="outline"><Link to="/login">Sign in</Link></Button>
            </div>
            <ul className="mt-8 grid grid-cols-2 gap-3 text-sm text-muted-foreground sm:max-w-md">
              {["End-to-end encryption","Secure key sharing","Team sharing via orgs","Synced across devices"].map((t) => (
                <li key={t} className="flex items-center gap-2"><Check className="h-4 w-4 text-primary" /> {t}</li>
              ))}
            </ul>
          </div>
          <div className="relative">
            <div className="absolute -inset-6 -z-10 rounded-3xl bg-gradient-to-br from-primary/10 via-transparent to-gold/20 blur-2xl" />
            <div className="rounded-2xl border border-border bg-card p-6 shadow-elegant">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <div className="grid h-9 w-9 place-items-center rounded-lg bg-vault text-primary-foreground"><Lock className="h-4 w-4" /></div>
                  <div>
                    <p className="text-xs uppercase tracking-wider text-muted-foreground">Vault</p>
                    <p className="font-display text-lg">12 items · unlocked</p>
                  </div>
                </div>
                <span className="rounded-full border border-gold/40 bg-gold/10 px-2 py-0.5 text-xs text-gold-foreground">Encrypted</span>
              </div>
              <div className="mt-6 space-y-3">
                {[{n:"GitHub",u:"alex@ncpl.io"},{n:"Vercel",u:"alex@ncpl.io"},{n:"Banco Nacional",u:"•••• 4421"},{n:"iCloud",u:"alex@ncpl.io"}].map((row) => (
                  <div key={row.n} className="flex items-center justify-between rounded-lg border border-border bg-background/50 px-4 py-3">
                    <div className="flex items-center gap-3">
                      <div className="grid h-8 w-8 place-items-center rounded-md bg-primary/10 text-primary"><KeyRound className="h-4 w-4" /></div>
                      <div><p className="text-sm font-medium">{row.n}</p><p className="text-xs text-muted-foreground">{row.u}</p></div>
                    </div>
                    <span className="text-xs text-muted-foreground">••••••••••</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </section>

      <section id="features" className="border-t border-border/60 bg-card/40 py-24">
        <div className="mx-auto max-w-6xl px-6">
          <h2 className="font-display text-4xl">Everything a serious vault should do.</h2>
          <div className="mt-12 grid gap-6 md:grid-cols-3">
            {[
              { icon: KeyRound, title: "Encrypted password vault", body: "Unlimited logins, encrypted client-side before they ever touch storage." },
              { icon: Sparkles, title: "Strong password generator", body: "Cryptographically random passwords with full control." },
              { icon: StickyNote, title: "Secure notes", body: "Save confidential notes and sensitive information alongside your logins." },
              { icon: Users, title: "Team sharing", body: "Share individual items with an organization — recipients hold their own keys." },
              { icon: ShieldCheck, title: "Zero-knowledge by design", body: "Your master password derives the keys on your device. Server sees only ciphertext." },
            ].map(({ icon: Icon, title, body }) => (
              <div key={title} className="group rounded-xl border border-border bg-card p-6 transition-shadow hover:shadow-elegant">
                <div className="grid h-10 w-10 place-items-center rounded-lg bg-primary/10 text-primary"><Icon className="h-5 w-5" /></div>
                <h3 className="mt-5 text-lg font-semibold">{title}</h3>
                <p className="mt-2 text-sm text-muted-foreground">{body}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section id="security" className="py-24">
        <div className="mx-auto grid max-w-6xl items-center gap-14 px-6 md:grid-cols-2">
          <div className="rounded-2xl border border-border bg-vault p-8 text-primary-foreground shadow-elegant">
            <p className="text-xs uppercase tracking-[0.2em] text-gold">Security model</p>
            <h3 className="mt-3 font-display text-3xl">Zero-knowledge, end to end.</h3>
            <ol className="mt-6 space-y-4 text-sm text-primary-foreground/80">
              {[
                "Your master password derives an encryption key entirely on your device.",
                "Each vault item is encrypted individually in your browser before leaving your device.",
                "Item keys are wrapped with your public key. The server stores only ciphertext and opaque wrapped keys.",
                "Sharing re-wraps the item key for each recipient using their public key — never reveals the master.",
              ].map((t, i) => (
                <li key={t} className="flex gap-3">
                  <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-gold text-gold-foreground text-xs font-semibold">{i + 1}</span>
                  <span>{t}</span>
                </li>
              ))}
            </ol>
          </div>
          <div>
            <h2 className="font-display text-4xl">Your master password <span className="text-gradient-gold">never leaves your device.</span></h2>
            <p className="mt-4 max-w-xl text-muted-foreground">
              Military-grade encryption processed entirely on your device — the server never sees your master password or plaintext data.
            </p>
          </div>
        </div>
      </section>

      <section id="sharing" className="border-t border-border/60 bg-card/40 py-24">
        <div className="mx-auto max-w-6xl px-6 text-center">
          <h2 className="font-display text-4xl">Share without compromising zero-knowledge.</h2>
          <p className="mx-auto mt-3 max-w-2xl text-muted-foreground">
            Create an organization, invite teammates by email, and share individual vault items. Each recipient
            decrypts with their own key — your master password is never shared.
          </p>
          <Button asChild size="lg" className="mt-8 shadow-elegant"><Link to="/login">Start sharing</Link></Button>
        </div>
      </section>

      <footer className="border-t border-border/60 py-10">
        <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-3 px-6 text-sm text-muted-foreground md:flex-row">
          <p>© {new Date().getFullYear()} NCPL Pass. Zero-knowledge by design.</p>
          <p className="font-display tracking-wide">NCPL · Pass</p>
        </div>
      </footer>
    </div>
  );
}
