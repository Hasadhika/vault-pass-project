// Holds the authenticated user's master AES key + RSA keypair in memory.
// Everything here is browser-only — never sent to the server.
//
// Session persistence: after a successful unlock the RSA private key is saved
// (encrypted with a session-scoped key held only in JS memory) into sessionStorage.
// The session-scoped key is never written to disk, so the sessionStorage blob is
// useless to anyone who reads the storage file directly (disk forensics, etc.).
// A hard page refresh clears the in-memory key → user must re-unlock.
//
// Rate-limiting: after MAX_UNLOCK_ATTEMPTS consecutive wrong master passwords
// the user is signed out of Supabase auth and must re-authenticate.
//
// KDF migration: existing PBKDF2 (v1) accounts are transparently upgraded to
// Argon2id (v2) on their next successful unlock without any user action.

import { useSyncExternalStore } from "react";
import {
  KDF_VERSION_ARGON2ID,
  KDF_VERSION_PBKDF2,
  decryptBytes,
  decryptPrivateKey,
  deriveMasterKey,
  deriveMasterKeyArgon2,
  encryptBytes,
  encryptPrivateKey,
  exportPublicKeyB64,
  fromB64,
  generateRsaKeypair,
  generateSessionKey,
  importPublicKeyB64,
  newSaltB64,
  toB64,
} from "./crypto";
import { supabase } from "@/integrations/supabase/client";

export type SessionStatus = "checking" | "signed-out" | "needs-unlock" | "unlocked";

interface SessionState {
  status: SessionStatus;
  userId: string | null;
  email: string | null;
  masterKey: CryptoKey | null;
  privateKey: CryptoKey | null;
  publicKey: CryptoKey | null;
  publicKeyB64: string | null;
  error: string | null;
  /** Remaining unlock attempts before lockout (null = no failure yet). */
  attemptsLeft: number | null;
}

let state: SessionState = {
  status: "checking",
  userId: null,
  email: null,
  masterKey: null,
  privateKey: null,
  publicKey: null,
  publicKeyB64: null,
  error: null,
  attemptsLeft: null,
};
const listeners = new Set<() => void>();
function emit() { listeners.forEach((l) => l()); }
function set(patch: Partial<SessionState>) { state = { ...state, ...patch }; emit(); }

// ── Unlock-attempt rate limiting ──────────────────────────────────────────────
// Uses localStorage so the counter persists across tab close/reopen,
// preventing the trivial bypass of just refreshing the page.
const MAX_UNLOCK_ATTEMPTS = 5;
const ATTEMPTS_LS_KEY = "ncpl_pass_unlock_attempts";

function getFailCount(): number {
  try { return parseInt(localStorage.getItem(ATTEMPTS_LS_KEY) ?? "0", 10) || 0; } catch { return 0; }
}
function incFailCount(): number {
  const n = getFailCount() + 1;
  try { localStorage.setItem(ATTEMPTS_LS_KEY, String(n)); } catch { /* ignore */ }
  return n;
}
function resetFailCount() {
  try { localStorage.removeItem(ATTEMPTS_LS_KEY); } catch { /* ignore */ }
}
// ─────────────────────────────────────────────────────────────────────────────

// ── sessionStorage persistence ────────────────────────────────────────────────
// Version bumped to v2 — new format stores the private key encrypted, not raw.
const SS_KEY = "ncpl_pass_v2";

// The session encryption key lives ONLY in module memory.
// It is never written to disk. This means a hard page refresh clears it,
// but protects the sessionStorage blob from out-of-process reads.
let sessionEncKey: CryptoKey | null = null;

interface PersistedSession {
  userId: string;
  email: string | null;
  publicKeyB64: string;
  /** PKCS8 private key encrypted with sessionEncKey (AES-256-GCM). */
  encPrivCt: string;
  encPrivIv: string;
}

async function persistSession(): Promise<void> {
  const s = state;
  if (!s.privateKey || !s.userId || !s.publicKeyB64) return;
  try {
    if (!sessionEncKey) sessionEncKey = await generateSessionKey();
    const pkcs8 = await crypto.subtle.exportKey("pkcs8", s.privateKey);
    const { iv, ct } = await encryptBytes(sessionEncKey, pkcs8);
    const payload: PersistedSession = {
      userId: s.userId,
      email: s.email,
      publicKeyB64: s.publicKeyB64,
      encPrivCt: ct,
      encPrivIv: iv,
    };
    sessionStorage.setItem(SS_KEY, JSON.stringify(payload));
  } catch {
    // Best-effort: if it fails the user just re-unlocks on the next refresh.
  }
}

async function tryRestoreSession(expectedUserId: string): Promise<boolean> {
  try {
    // No session key in memory → page was hard-refreshed, must re-unlock.
    if (!sessionEncKey) return false;

    const raw = sessionStorage.getItem(SS_KEY);
    if (!raw) return false;

    const saved = JSON.parse(raw) as PersistedSession;
    if (saved.userId !== expectedUserId) {
      sessionStorage.removeItem(SS_KEY);
      return false;
    }

    const pkcs8 = await decryptBytes(sessionEncKey, saved.encPrivIv, saved.encPrivCt);
    const privateKey = await crypto.subtle.importKey(
      "pkcs8",
      pkcs8,
      { name: "RSA-OAEP", hash: "SHA-256" },
      true,
      ["unwrapKey", "decrypt"],
    );
    const publicKey = await importPublicKeyB64(saved.publicKeyB64);

    set({
      status: "unlocked",
      userId: saved.userId,
      email: saved.email,
      privateKey,
      publicKey,
      publicKeyB64: saved.publicKeyB64,
      masterKey: null,
      error: null,
      attemptsLeft: null,
    });
    return true;
  } catch {
    sessionStorage.removeItem(SS_KEY);
    return false;
  }
}

function clearPersistedSession() {
  try { sessionStorage.removeItem(SS_KEY); } catch { /* ignore */ }
  sessionEncKey = null;
}
// ─────────────────────────────────────────────────────────────────────────────

export const sessionStore = {
  subscribe(l: () => void) { listeners.add(l); return () => listeners.delete(l); },
  getSnapshot(): SessionState { return state; },

  reset() {
    clearPersistedSession();
    set({
      status: "signed-out", userId: null, email: null,
      masterKey: null, privateKey: null, publicKey: null, publicKeyB64: null,
      error: null, attemptsLeft: null,
    });
  },

  setSignedIn(userId: string, email: string | null) {
    set({ status: "needs-unlock", userId, email, error: null, attemptsLeft: null });
  },

  async unlockWithPassword(password: string): Promise<{ ok: boolean; error?: string }> {
    if (!state.userId) return { ok: false, error: "Not signed in" };

    // Rate-limit check before doing any crypto work.
    const failsBefore = getFailCount();
    if (failsBefore >= MAX_UNLOCK_ATTEMPTS) {
      await supabase.auth.signOut();
      sessionStore.reset();
      resetFailCount();
      return { ok: false, error: "Too many failed attempts. Please sign in again." };
    }

    try {
      const { data: profile, error: pErr } = await supabase
        .from("profiles")
        .select("public_key, encrypted_private_key, pk_iv, pk_salt, kdf_version")
        .eq("id", state.userId)
        .maybeSingle();
      if (pErr) throw pErr;

      let masterKey: CryptoKey;
      let pub: CryptoKey;
      let priv: CryptoKey;
      let pubB64: string;

      if (!profile?.public_key || !profile.encrypted_private_key || !profile.pk_iv || !profile.pk_salt) {
        // ── First unlock: bootstrap keypair with Argon2id ──────────────────
        const salt = newSaltB64(32);
        masterKey = await deriveMasterKeyArgon2(password, salt);
        const kp = await generateRsaKeypair();
        pub = kp.publicKey;
        priv = kp.privateKey;
        pubB64 = await exportPublicKeyB64(pub);
        const { iv, ct } = await encryptPrivateKey(priv, masterKey);
        const { error: upErr } = await supabase
          .from("profiles")
          .update({
            public_key: pubB64,
            encrypted_private_key: ct,
            pk_iv: iv,
            pk_salt: salt,
            kdf_version: KDF_VERSION_ARGON2ID,
          })
          .eq("id", state.userId);
        if (upErr) throw upErr;
      } else {
        // ── Subsequent unlock: use whichever KDF was stored ────────────────
        const kdfVersion = profile.kdf_version ?? KDF_VERSION_PBKDF2;

        if (kdfVersion === KDF_VERSION_ARGON2ID) {
          masterKey = await deriveMasterKeyArgon2(password, profile.pk_salt);
        } else {
          // Legacy PBKDF2 path
          masterKey = await deriveMasterKey(password, profile.pk_salt);
        }

        try {
          priv = await decryptPrivateKey(profile.pk_iv, profile.encrypted_private_key, masterKey);
        } catch {
          // Wrong password — increment fail counter.
          const fails = incFailCount();
          const left = MAX_UNLOCK_ATTEMPTS - fails;
          set({ attemptsLeft: left });
          if (left <= 0) {
            await supabase.auth.signOut();
            sessionStore.reset();
            resetFailCount();
            return { ok: false, error: "Too many failed attempts. Please sign in again." };
          }
          return {
            ok: false,
            error: `Wrong password. ${left} attempt${left === 1 ? "" : "s"} remaining.`,
          };
        }

        pub = await importPublicKeyB64(profile.public_key);
        pubB64 = profile.public_key;

        // ── Transparent KDF upgrade: PBKDF2 → Argon2id ────────────────────
        if (kdfVersion !== KDF_VERSION_ARGON2ID) {
          try {
            const newSalt = newSaltB64(32);
            const newMasterKey = await deriveMasterKeyArgon2(password, newSalt);
            const { iv: newIv, ct: newCt } = await encryptPrivateKey(priv, newMasterKey);
            await supabase
              .from("profiles")
              .update({
                encrypted_private_key: newCt,
                pk_iv: newIv,
                pk_salt: newSalt,
                kdf_version: KDF_VERSION_ARGON2ID,
              })
              .eq("id", state.userId);
            // Use the new master key going forward in this session.
            masterKey = newMasterKey;
          } catch {
            // Migration is best-effort — the old PBKDF2 key works fine as-is.
          }
        }
      }

      // Successful unlock — reset fail counter.
      resetFailCount();

      set({
        status: "unlocked",
        masterKey,
        privateKey: priv,
        publicKey: pub,
        publicKeyB64: pubB64,
        error: null,
        attemptsLeft: null,
      });

      persistSession().catch(() => { /* best-effort */ });

      return { ok: true };
    } catch (e) {
      return { ok: false, error: e instanceof Error ? e.message : String(e) };
    }
  },

  lock() {
    clearPersistedSession();
    set({
      status: "needs-unlock",
      masterKey: null, privateKey: null, publicKey: null, publicKeyB64: null,
      attemptsLeft: null,
    });
  },
};

export function useSession() {
  return useSyncExternalStore(
    sessionStore.subscribe,
    sessionStore.getSnapshot,
    () => state,
  );
}

// ── Wire Supabase auth → session store ───────────────────────────────────────
let initialAuthCheckDone = false;

if (typeof window !== "undefined") {
  supabase.auth.getSession().then(async ({ data }) => {
    const user = data.session?.user;
    if (user) {
      const restored = await tryRestoreSession(user.id);
      if (!restored) {
        sessionStore.setSignedIn(user.id, user.email ?? null);
      }
    } else {
      sessionStore.reset();
    }
    initialAuthCheckDone = true;
  });

  supabase.auth.onAuthStateChange((_event, session) => {
    if (!initialAuthCheckDone) return;
    if (session?.user) {
      const cur = sessionStore.getSnapshot();
      if (cur.status === "unlocked" && cur.userId === session.user.id) return;
      sessionStore.setSignedIn(session.user.id, session.user.email ?? null);
    } else {
      sessionStore.reset();
    }
  });
}
