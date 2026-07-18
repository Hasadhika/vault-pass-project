import { useQuery, useQueryClient } from "@tanstack/react-query";
import { listItems, type VaultItemType, type DecryptedItem } from "./cloud-vault";
import { useSession } from "./session-store";

export function useVaultItems(type?: VaultItemType) {
  const s = useSession();
  return useQuery({
    queryKey: ["vault", type ?? "all", s.userId, s.status],
    queryFn: () => listItems(type),
    enabled: s.status === "unlocked",
  });
}

export function useInvalidateVault() {
  const qc = useQueryClient();
  return () => qc.invalidateQueries({ queryKey: ["vault"] });
}

export type { DecryptedItem };
