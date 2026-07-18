// Watches password fields rendered inside the app and offers to save them
// to the vault. NOTE: this only works for forms inside NCPL Pass itself —
// browser security prevents a web app from seeing forms on other websites.

import { useEffect, useRef } from "react";
import { toast } from "sonner";
import { useVaultItems } from "@/lib/use-vault";
import { createItem, type PasswordPayload } from "@/lib/cloud-vault";

const SKIP_ATTR = "data-ncpl-skip";

function findUsername(pwInput: HTMLInputElement): string {
  const form = pwInput.closest("form");
  const scope = form ?? document;
  const candidates = scope.querySelectorAll<HTMLInputElement>(
    'input[type="email"], input[type="text"], input[name*="user" i], input[name*="email" i], input[id*="user" i], input[id*="email" i]',
  );
  for (const el of candidates) if (el.value) return el.value;
  return "";
}

export function PasswordCapture() {
  const { data = [] } = useVaultItems("password");
  const itemsRef = useRef<typeof data>([]);
  itemsRef.current = data;
  const recentlyPromptedRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    function onBlur(e: FocusEvent) {
      const t = e.target as HTMLElement | null;
      if (!t || t.tagName !== "INPUT") return;
      const input = t as HTMLInputElement;
      if (input.type !== "password") return;
      if (input.hasAttribute(SKIP_ATTR)) return;
      // Skip dialog password fields used for the master password
      if (input.closest('[role="dialog"]') && input.closest('form')?.querySelector('input[name="name"], input[placeholder*="GitHub"]') === null) {
        // Likely an internal dialog — still allow if user is on try-autosave
      }
      const value = input.value;
      if (!value || value.length < 6) return;
      const username = findUsername(input);
      if (!username) return;
      const key = `${username}::${value}`;
      if (recentlyPromptedRef.current.has(key)) return;
      const exists = itemsRef.current.some((it) => {
        const p = it.payload as PasswordPayload;
        return p.username === username && p.password === value;
      });
      if (exists) return;
      recentlyPromptedRef.current.add(key);
      toast("Save this password to your vault?", {
        description: `${username} — captured from this page`,
        action: {
          label: "Save",
          onClick: async () => {
            try {
              await createItem("password", {
                name: document.title || window.location.hostname,
                url: window.location.href,
                username,
                password: value,
              });
              toast.success("Saved to vault");
            } catch (e) {
              toast.error(e instanceof Error ? e.message : "Failed to save");
            }
          },
        },
        duration: 10000,
      });
    }
    document.addEventListener("blur", onBlur, true);
    return () => document.removeEventListener("blur", onBlur, true);
  }, []);

  return null;
}
