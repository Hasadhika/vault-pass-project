// Encrypted vault CRUD against Supabase. Items are encrypted client-side with a
// per-item AES key, and the AES key is wrapped per recipient via RSA-OAEP.

import { supabase } from "@/integrations/supabase/client";
import {
  decryptWithItemKey,
  encryptWithItemKey,
  generateItemKey,
  importPublicKeyB64,
  unwrapItemKey,
  wrapItemKeyFor,
} from "./crypto";
import { sessionStore } from "./session-store";

export type VaultItemType = "password" | "note";

export interface PasswordPayload {
  name: string;
  url?: string;
  username: string;
  password: string;
  notes?: string;
}
export interface NotePayload {
  name: string;
  content: string;
}
export type AnyPayload = PasswordPayload | NotePayload;

export interface DecryptedItem<P = AnyPayload> {
  id: string;
  ownerId: string;
  type: VaultItemType;
  payload: P;
  updatedAt: string;
}

function requireKeys() {
  const s = sessionStore.getSnapshot();
  if (s.status !== "unlocked" || !s.privateKey || !s.publicKey || !s.userId) {
    throw new Error("Vault is locked");
  }
  return { userId: s.userId, privateKey: s.privateKey, publicKey: s.publicKey };
}

export async function listItems(type?: VaultItemType): Promise<DecryptedItem[]> {
  const { userId, privateKey } = requireKeys();
  let q = supabase
    .from("vault_items")
    .select("id, owner_id, type, ciphertext, iv, updated_at, item_keys!inner(wrapped_key, user_id)")
    .eq("item_keys.user_id", userId)
    .order("updated_at", { ascending: false });
  if (type) q = q.eq("type", type);
  const { data, error } = await q;
  if (error) throw error;
  const out: DecryptedItem[] = [];
  for (const row of data ?? []) {
    const wrapped = (row.item_keys as unknown as { wrapped_key: string }[])[0]?.wrapped_key;
    if (!wrapped) continue;
    try {
      const itemKey = await unwrapItemKey(privateKey, wrapped);
      const payload = await decryptWithItemKey<AnyPayload>(itemKey, row.iv, row.ciphertext);
      out.push({
        id: row.id,
        ownerId: row.owner_id,
        type: row.type as VaultItemType,
        payload,
        updatedAt: row.updated_at,
      });
    } catch (e) {
      console.warn("decrypt failed for item", row.id, e);
    }
  }
  return out;
}

export async function createItem(type: VaultItemType, payload: AnyPayload): Promise<string> {
  const { userId, publicKey } = requireKeys();
  const itemKey = await generateItemKey();
  const { iv, ct } = await encryptWithItemKey(itemKey, payload);

  const { data: ins, error } = await supabase
    .from("vault_items")
    .insert({ owner_id: userId, type, ciphertext: ct, iv })
    .select("id")
    .single();
  if (error) throw error;
  const wrapped = await wrapItemKeyFor(publicKey, itemKey);
  const { error: kErr } = await supabase
    .from("item_keys")
    .insert({ item_id: ins.id, user_id: userId, wrapped_key: wrapped });
  if (kErr) throw kErr;
  return ins.id;
}

export async function updateItem(id: string, payload: AnyPayload): Promise<void> {
  const { userId, privateKey } = requireKeys();
  const { data: keyRow, error: kErr } = await supabase
    .from("item_keys")
    .select("wrapped_key")
    .eq("item_id", id)
    .eq("user_id", userId)
    .maybeSingle();
  if (kErr) throw kErr;
  if (!keyRow) throw new Error("no key access");
  const itemKey = await unwrapItemKey(privateKey, keyRow.wrapped_key);
  const { iv, ct } = await encryptWithItemKey(itemKey, payload);
  const { error } = await supabase
    .from("vault_items")
    .update({ ciphertext: ct, iv })
    .eq("id", id);
  if (error) throw error;
}

export async function deleteItem(id: string): Promise<void> {
  // Remove all child rows that reference vault_items (no CASCADE on FKs).
  const { error: keyErr } = await supabase.from("item_keys").delete().eq("item_id", id);
  if (keyErr) throw keyErr;

  const { error: dsErr } = await supabase.from("direct_shares").delete().eq("item_id", id);
  if (dsErr) throw dsErr;

  const { error: siErr } = await supabase.from("shared_items").delete().eq("item_id", id);
  if (siErr) throw siErr;

  const { data, error } = await supabase
    .from("vault_items")
    .delete()
    .eq("id", id)
    .select("id");
  if (error) throw error;
  if (!data || data.length === 0) throw new Error("Delete failed — you may not have permission to delete this item.");
}

/** Share an item directly with a user by their email address. */
export async function shareItemWithUser(
  itemId: string,
  targetEmail: string,
): Promise<void> {
  const { userId, privateKey } = requireKeys();

  // Look up the target user's profile and public key
  const { data: profile, error: profErr } = await supabase
    .from("profiles")
    .select("id, public_key")
    .eq("email", targetEmail.toLowerCase().trim())
    .maybeSingle();
  if (profErr) throw profErr;
  if (!profile) throw new Error(`No NCPL Pass account found for ${targetEmail}`);
  if (!profile.public_key) throw new Error(`${targetEmail} hasn't unlocked their vault yet`);
  if (profile.id === userId) throw new Error("Cannot share with yourself");

  // Decrypt this item's key with our private key
  const { data: keyRow, error: kErr } = await supabase
    .from("item_keys")
    .select("wrapped_key")
    .eq("item_id", itemId)
    .eq("user_id", userId)
    .maybeSingle();
  if (kErr) throw kErr;
  if (!keyRow) throw new Error("You don't have key access to this item");

  const itemKey = await unwrapItemKey(privateKey, keyRow.wrapped_key);

  // Re-wrap the item key for the target user's public key
  const targetPub = await importPublicKeyB64(profile.public_key);
  const wrappedForTarget = await wrapItemKeyFor(targetPub, itemKey);

  // Write the wrapped key for the recipient via security-definer RPC
  const { error: ikErr } = await supabase.rpc("share_item_key", {
    _item_id: itemId,
    _user_id: profile.id,
    _wrapped: wrappedForTarget,
  });
  if (ikErr) throw new Error(`Key share failed: ${ikErr.message}`);

  // Record the direct share via security-definer RPC
  const { error: dsErr } = await supabase.rpc("record_direct_share", {
    _item_id: itemId,
    _shared_with: profile.id,
  });
  if (dsErr) throw new Error(`Share record failed: ${dsErr.message}`);
}

/** Share an item with every member of an org, or a specific subset of members. */
export async function shareItemWithOrg(
  itemId: string,
  orgId: string,
  selectedUserIds?: string[],
  itemName?: string,
): Promise<{ shared: number }> {
  const { userId, privateKey } = requireKeys();

  const { data: keyRow, error: kErr } = await supabase
    .from("item_keys")
    .select("wrapped_key")
    .eq("item_id", itemId)
    .eq("user_id", userId)
    .maybeSingle();
  if (kErr) throw kErr;
  if (!keyRow) throw new Error("no key access");
  const itemKey = await unwrapItemKey(privateKey, keyRow.wrapped_key);

  const { data: members, error: mErr } = await supabase
    .from("organization_members")
    .select("user_id")
    .eq("org_id", orgId);
  if (mErr) throw mErr;

  let count = 0;
  const errors: string[] = [];
  for (const m of members ?? []) {
    if (m.user_id === userId) continue;
    if (selectedUserIds && !selectedUserIds.includes(m.user_id)) continue;

    const { data: prof } = await supabase
      .from("profiles")
      .select("public_key")
      .eq("id", m.user_id)
      .maybeSingle();
    if (!prof?.public_key) {
      errors.push(`Member ${m.user_id.slice(0, 6)} has not unlocked their vault yet`);
      continue;
    }

    const pub = await importPublicKeyB64(prof.public_key);
    const wrapped = await wrapItemKeyFor(pub, itemKey);
    const { error: insErr } = await supabase.rpc("share_item_key", {
      _item_id: itemId,
      _user_id: m.user_id,
      _wrapped: wrapped,
    });
    if (insErr) {
      errors.push(`Key for ${m.user_id.slice(0, 6)}: ${insErr.message}`);
    } else {
      count++;
    }
  }

  const { error: siErr } = await supabase.rpc("record_org_share", {
    _item_id: itemId,
    _org_id: orgId,
    _item_name: itemName ?? null,
  });
  if (siErr) throw new Error(`Org share record failed: ${siErr.message}`);

  if (count === 0 && errors.length > 0) {
    throw new Error(errors[0]);
  }

  return { shared: count };
}
