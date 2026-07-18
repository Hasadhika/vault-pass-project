export interface GenOptions {
  length: number; upper: boolean; lower: boolean; digits: boolean; symbols: boolean;
}
const SETS = {
  upper: "ABCDEFGHJKLMNPQRSTUVWXYZ",
  lower: "abcdefghijkmnopqrstuvwxyz",
  digits: "23456789",
  symbols: "!@#$%^&*()-_=+[]{}<>?/",
};
function randInt(max: number) { const b = new Uint32Array(1); crypto.getRandomValues(b); return b[0] % max; }
export function generatePassword(o: GenOptions): string {
  const pools: string[] = [];
  if (o.upper) pools.push(SETS.upper);
  if (o.lower) pools.push(SETS.lower);
  if (o.digits) pools.push(SETS.digits);
  if (o.symbols) pools.push(SETS.symbols);
  if (!pools.length) return "";
  const all = pools.join("");
  const out: string[] = [];
  for (const p of pools) out.push(p[randInt(p.length)]);
  while (out.length < o.length) out.push(all[randInt(all.length)]);
  for (let i = out.length - 1; i > 0; i--) { const j = randInt(i + 1); [out[i], out[j]] = [out[j], out[i]]; }
  return out.slice(0, o.length).join("");
}
export function strengthScore(pw: string) {
  let s = 0;
  if (pw.length >= 8) s++;
  if (pw.length >= 14) s++;
  if (/[A-Z]/.test(pw) && /[a-z]/.test(pw)) s++;
  if (/\d/.test(pw) && /[^A-Za-z0-9]/.test(pw)) s++;
  const labels = ["Very weak", "Weak", "Fair", "Strong", "Excellent"] as const;
  return { score: Math.min(4, s), label: labels[Math.min(4, s)] };
}
