import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { Copy, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Slider } from "@/components/ui/slider";
import { Switch } from "@/components/ui/switch";
import { generatePassword, strengthScore } from "@/lib/password-gen";

export const Route = createFileRoute("/app/generator")({ component: GeneratorPage });

function GeneratorPage() {
  const [length, setLength] = useState(20);
  const [upper, setUpper] = useState(true);
  const [lower, setLower] = useState(true);
  const [digits, setDigits] = useState(true);
  const [symbols, setSymbols] = useState(true);
  const [value, setValue] = useState("");

  const regen = useMemo(
    () => () => setValue(generatePassword({ length, upper, lower, digits, symbols })),
    [length, upper, lower, digits, symbols],
  );
  useEffect(() => { regen(); }, [regen]);

  const s = strengthScore(value);

  return (
    <div className="mx-auto max-w-2xl">
      <h1 className="font-display text-3xl">Password generator</h1>
      <p className="text-sm text-muted-foreground">Cryptographically strong passwords, generated locally.</p>

      <div className="mt-6 rounded-2xl border border-border bg-card p-6 shadow-elegant">
        <div className="flex items-center gap-3 rounded-lg bg-muted px-4 py-3 font-mono text-lg break-all">
          {value}
        </div>
        <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <div className="flex h-2 w-40 overflow-hidden rounded-full bg-muted">
              <div
                className="h-full transition-all"
                style={{
                  width: `${((s.score + 1) / 5) * 100}%`,
                  background: s.score >= 3 ? "var(--primary)" : s.score >= 2 ? "var(--gold)" : "var(--destructive)",
                }}
              />
            </div>
            <span className="text-xs text-muted-foreground">{s.label}</span>
          </div>
          <div className="flex gap-2">
            <Button variant="outline" onClick={regen}><RefreshCw className="h-4 w-4" /> Regenerate</Button>
            <Button onClick={() => navigator.clipboard.writeText(value)}><Copy className="h-4 w-4" /> Copy</Button>
          </div>
        </div>

        <div className="mt-8 space-y-6">
          <div>
            <div className="mb-2 flex items-center justify-between">
              <Label>Length</Label>
              <span className="text-sm text-muted-foreground">{length}</span>
            </div>
            <Slider value={[length]} min={8} max={64} step={1} onValueChange={(v) => setLength(v[0])} />
          </div>
          {[
            { label: "Uppercase (A-Z)", val: upper, set: setUpper },
            { label: "Lowercase (a-z)", val: lower, set: setLower },
            { label: "Digits (0-9)", val: digits, set: setDigits },
            { label: "Symbols (!@#$)", val: symbols, set: setSymbols },
          ].map((o) => (
            <div key={o.label} className="flex items-center justify-between rounded-lg border border-border bg-background/50 px-4 py-3">
              <Label>{o.label}</Label>
              <Switch checked={o.val} onCheckedChange={o.set} />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
