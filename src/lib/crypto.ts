// Zero-knowledge crypto primitives used by NCPL Pass.
// - Argon2id (64 MB, 3 iter) -> AES-GCM 256 for master key  [v2, new accounts]
// - PBKDF2-SHA256 (250k iters) -> AES-GCM 256                [v1, legacy — migrated on next unlock]
// - RSA-OAEP 2048 / SHA-256 keypair per user (public key shared, private key encrypted at rest)
// - AES-GCM 256 per-item key for vault items (wrapped per recipient with their RSA public key)

import { argon2id } from "@noble/hashes/argon2.js";

const PBKDF2_ITERATIONS = 250_000;

export const KDF_VERSION_PBKDF2 = 1;
export const KDF_VERSION_ARGON2ID = 2;

export function toB64(buf: ArrayBuffer | Uint8Array): string {
  const bytes = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  let s = "";
  for (let i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]);
  return btoa(s);
}
export function fromB64(b64: string): Uint8Array<ArrayBuffer> {
  const s = atob(b64);
  const buf = new ArrayBuffer(s.length);
  const bytes = new Uint8Array(buf);
  for (let i = 0; i < s.length; i++) bytes[i] = s.charCodeAt(i);
  return bytes;
}

// Default 32 bytes (NIST SP 800-132 recommends ≥32).
export function newSaltB64(bytes = 32): string {
  return toB64(crypto.getRandomValues(new Uint8Array(bytes)).buffer);
}

// --- Key Derivation Functions ---

/** Argon2id (v2) — memory-hard KDF. Used for all new accounts. */
export async function deriveMasterKeyArgon2(password: string, saltB64: string): Promise<CryptoKey> {
  const salt = fromB64(saltB64);
  // OWASP 2024: m=65536 (64 MB), t=3 iterations, p=1.
  // Synchronous but acceptable (~1–2s) — UI shows "Decrypting..." during this.
  const keyBytes = argon2id(new TextEncoder().encode(password), salt, {
    m: 65536,
    t: 3,
    p: 1,
    dkLen: 32,
  });
  return crypto.subtle.importKey(
    "raw",
    keyBytes,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt", "wrapKey", "unwrapKey"],
  );
}

/** PBKDF2-SHA256 (v1) — kept for migrating legacy accounts. */
export async function deriveMasterKey(password: string, saltB64: string): Promise<CryptoKey> {
  const baseKey = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(password),
    "PBKDF2",
    false,
    ["deriveKey"],
  );
  return crypto.subtle.deriveKey(
    { name: "PBKDF2", salt: fromB64(saltB64), iterations: PBKDF2_ITERATIONS, hash: "SHA-256" },
    baseKey,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt", "wrapKey", "unwrapKey"],
  );
}

// --- AES-GCM JSON helpers (used for local-only blobs and session storage) ---

export async function encryptJson(
  key: CryptoKey,
  data: unknown,
): Promise<{ iv: string; ct: string }> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv },
    key,
    new TextEncoder().encode(JSON.stringify(data)),
  );
  return { iv: toB64(iv.buffer), ct: toB64(ct) };
}

export async function decryptJson<T>(key: CryptoKey, iv: string, ct: string): Promise<T> {
  const pt = await crypto.subtle.decrypt(
    { name: "AES-GCM", iv: fromB64(iv) },
    key,
    fromB64(ct),
  );
  return JSON.parse(new TextDecoder().decode(pt)) as T;
}

// --- Session-storage encryption helpers ---
// The sessionEncKey lives only in JS module memory (lost on page refresh).
// This means sessionStorage blobs are useless without the in-memory key,
// protecting against out-of-process reads (disk forensics, cross-origin leaks).

/** Encrypt arbitrary bytes with a session-scoped AES-GCM key. */
export async function encryptBytes(
  key: CryptoKey,
  data: ArrayBuffer,
): Promise<{ iv: string; ct: string }> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, data);
  return { iv: toB64(iv.buffer), ct: toB64(ct) };
}

/** Decrypt bytes previously encrypted with encryptBytes. */
export async function decryptBytes(
  key: CryptoKey,
  iv: string,
  ct: string,
): Promise<ArrayBuffer> {
  return crypto.subtle.decrypt(
    { name: "AES-GCM", iv: fromB64(iv) },
    key,
    fromB64(ct),
  );
}

/** Generate a random AES-256-GCM key for session-level encryption. */
export async function generateSessionKey(): Promise<CryptoKey> {
  return crypto.subtle.generateKey({ name: "AES-GCM", length: 256 }, false, [
    "encrypt",
    "decrypt",
  ]);
}

// --- RSA-OAEP keypair (for wrapping per-item AES keys) ---

export async function generateRsaKeypair(): Promise<CryptoKeyPair> {
  return crypto.subtle.generateKey(
    {
      name: "RSA-OAEP",
      modulusLength: 2048,
      publicExponent: new Uint8Array([1, 0, 1]),
      hash: "SHA-256",
    },
    true,
    ["wrapKey", "unwrapKey", "encrypt", "decrypt"],
  );
}

export async function exportPublicKeyB64(pub: CryptoKey): Promise<string> {
  const spki = await crypto.subtle.exportKey("spki", pub);
  return toB64(spki);
}
export async function importPublicKeyB64(b64: string): Promise<CryptoKey> {
  return crypto.subtle.importKey(
    "spki",
    fromB64(b64),
    { name: "RSA-OAEP", hash: "SHA-256" },
    true,
    ["wrapKey", "encrypt"],
  );
}

/** Encrypt the RSA private key with the master AES key. */
export async function encryptPrivateKey(
  priv: CryptoKey,
  masterKey: CryptoKey,
): Promise<{ iv: string; ct: string }> {
  const pkcs8 = await crypto.subtle.exportKey("pkcs8", priv);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, masterKey, pkcs8);
  return { iv: toB64(iv.buffer), ct: toB64(ct) };
}

export async function decryptPrivateKey(
  ivB64: string,
  ctB64: string,
  masterKey: CryptoKey,
): Promise<CryptoKey> {
  const pkcs8 = await crypto.subtle.decrypt(
    { name: "AES-GCM", iv: fromB64(ivB64) },
    masterKey,
    fromB64(ctB64),
  );
  return crypto.subtle.importKey(
    "pkcs8",
    pkcs8,
    { name: "RSA-OAEP", hash: "SHA-256" },
    true,
    ["unwrapKey", "decrypt"],
  );
}

// --- Per-item AES key ---

export async function generateItemKey(): Promise<CryptoKey> {
  return crypto.subtle.generateKey({ name: "AES-GCM", length: 256 }, true, [
    "encrypt",
    "decrypt",
  ]);
}

export async function encryptWithItemKey(
  key: CryptoKey,
  data: unknown,
): Promise<{ iv: string; ct: string }> {
  return encryptJson(key, data);
}
export async function decryptWithItemKey<T>(
  key: CryptoKey,
  iv: string,
  ct: string,
): Promise<T> {
  return decryptJson<T>(key, iv, ct);
}

/** Wrap an item key (raw AES bytes) with a recipient's RSA public key. */
export async function wrapItemKeyFor(recipientPub: CryptoKey, itemKey: CryptoKey): Promise<string> {
  const raw = await crypto.subtle.exportKey("raw", itemKey);
  const wrapped = await crypto.subtle.encrypt({ name: "RSA-OAEP" }, recipientPub, raw);
  return toB64(wrapped);
}

/** Unwrap an item key with the user's RSA private key. */
export async function unwrapItemKey(privKey: CryptoKey, wrappedB64: string): Promise<CryptoKey> {
  const raw = await crypto.subtle.decrypt({ name: "RSA-OAEP" }, privKey, fromB64(wrappedB64));
  return crypto.subtle.importKey("raw", raw, { name: "AES-GCM", length: 256 }, true, [
    "encrypt",
    "decrypt",
  ]);
}
