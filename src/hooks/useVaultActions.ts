import { useT, type MessageKey } from "../i18n";
import { useCallback, useMemo, useState } from "react";
import type { WalletNetwork } from "../context/WalletContext";
import { submitVaultAction } from "../services/vaultService";
import { APP_EXPECTED_NETWORK } from "../utils/networkMismatch";
import {
  VAULT_ACTIONS,
  evalVaultActionAuth,
  isApiMode,
  type VaultAction,
  type VaultActionAuth,
} from "../utils/vaultState";
import type { Vault } from "../types/vault";
import { mapActionErrorOutcome } from "./mapActionError";

export interface VaultActionModalConfig {
  title: string;
  message: string;
  confirmLabel: string;
}

export const VAULT_ACTION_CONFIG: Record<VaultAction, Record<keyof VaultActionModalConfig, MessageKey>> =
  {
    validate_milestone: {
      title: "vault.detail.validate",
      message:
        "vault.detail.validateMessage",
      confirmLabel: "vault.detail.confirmValidate",
    },
    extend_deadline: {
      title: "vault.detail.extend",
      message:
        "vault.detail.extendMessage",
      confirmLabel: "vault.detail.confirmExtend",
    },
    cancel_vault: {
      title: "vault.detail.cancel",
      message:
        "vault.detail.cancelMessage",
      confirmLabel: "vault.detail.cancel",
    },
  };

export interface UseVaultActionsOptions {
  walletAddress: string | null;
  walletNetwork: WalletNetwork | null;
  onChanged?: () => void | Promise<void>;
}

export interface UseVaultActionsResult {
  activeAction: VaultAction | null;
  activeActionConfig: VaultActionModalConfig | null;
  isSubmitting: boolean;
  isReloading: boolean;
  isVaultActionPending: boolean;
  actionError: string | null;
  actionConflict: boolean;
  authResults: Record<VaultAction, VaultActionAuth>;
  handleActionClick: (action: VaultAction) => void;
  handleModalClose: () => void;
  handleActionConfirm: () => Promise<void>;
  handleExtendDeadlineConfirm: (newDeadlineIso: string) => Promise<void>;
  handleConflictReload: () => Promise<void>;
}

export function useVaultActions(
  vault: Vault,
  { walletAddress, walletNetwork, onChanged }: UseVaultActionsOptions,
): UseVaultActionsResult {
  const t = useT();
  const [activeAction, setActiveAction] = useState<VaultAction | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isReloading, setIsReloading] = useState(false);
  const [actionError, setActionError] = useState<MessageKey | null>(null);
  const [actionConflict, setActionConflict] = useState(false);

  const authResults = useMemo(() => {
    const results = {} as Record<VaultAction, VaultActionAuth>;
    for (const action of VAULT_ACTIONS) {
      results[action] = evalVaultActionAuth({
        action,
        vault,
        walletAddress,
        walletNetwork,
        expectedNetwork: APP_EXPECTED_NETWORK,
        mode: isApiMode() ? "api" : "offline",
      });
    }
    return results;
  }, [vault, walletAddress, walletNetwork]);

  const handleActionClick = useCallback(
    (action: VaultAction) => {
      if (isSubmitting || isReloading) return;
      setActiveAction(action);
      setActionError(null);
      setActionConflict(false);
    },
    [isSubmitting, isReloading],
  );

  const handleModalClose = useCallback(() => {
    if (isSubmitting || isReloading) return;
    setActiveAction(null);
    setActionError(null);
    setActionConflict(false);
  }, [isSubmitting, isReloading]);

  const handleActionConfirm = useCallback(async () => {
    if (!activeAction || activeAction === "extend_deadline" || !walletAddress || isSubmitting) {
      return;
    }

    setActionError(null);
    setActionConflict(false);
    setIsSubmitting(true);
    try {
      await submitVaultAction(activeAction, vault.id, walletAddress);
      setActiveAction(null);
      await onChanged?.();
    } catch (err) {
      const outcome = mapActionErrorOutcome(err, activeAction);
      setActionError(outcome.messageKey);
      setActionConflict(outcome.kind === "conflict");
    } finally {
      setIsSubmitting(false);
    }
  }, [activeAction, walletAddress, isSubmitting, vault.id, onChanged]);

  const handleExtendDeadlineConfirm = useCallback(
    async (newDeadlineIso: string) => {
      if (activeAction !== "extend_deadline" || !walletAddress || isSubmitting) {
        return;
      }

      setActionError(null);
      setActionConflict(false);
      setIsSubmitting(true);
      try {
        await submitVaultAction("extend_deadline", vault.id, walletAddress, {
          newDeadline: newDeadlineIso,
          revision: vault.revision ?? "",
        });
        setActiveAction(null);
        await onChanged?.();
      } catch (err) {
        const outcome = mapActionErrorOutcome(err, "extend_deadline");
        setActionError(outcome.messageKey);
        setActionConflict(outcome.kind === "conflict");
      } finally {
        setIsSubmitting(false);
      }
    },
    [activeAction, walletAddress, isSubmitting, vault.id, vault.revision, onChanged],
  );

  const handleConflictReload = useCallback(async () => {
    if (isSubmitting || isReloading) return;
    setIsReloading(true);
    try {
      await onChanged?.();
      setActionError(null);
      setActionConflict(false);
    } finally {
      setIsReloading(false);
    }
  }, [isSubmitting, isReloading, onChanged]);

  return {
    activeAction,
    activeActionConfig: activeAction ? {
      title: t(VAULT_ACTION_CONFIG[activeAction].title),
      message: t(VAULT_ACTION_CONFIG[activeAction].message),
      confirmLabel: t(VAULT_ACTION_CONFIG[activeAction].confirmLabel),
    } : null,
    isSubmitting,
    isReloading,
    isVaultActionPending: isSubmitting || isReloading,
    actionError: actionError ? t(actionError) : null,
    actionConflict,
    authResults,
    handleActionClick,
    handleModalClose,
    handleActionConfirm,
    handleExtendDeadlineConfirm,
    handleConflictReload,
  };
}
