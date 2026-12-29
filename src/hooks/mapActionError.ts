import { en, type MessageKey } from "../i18n";
import { ApiError } from "../services/api";
import type { VaultAction } from "../types/vault";

export const GENERIC_ACTION_ERROR =
  "The action could not be submitted. Please try again.";

export type ActionErrorOutcome =
  | { kind: "conflict"; messageKey: MessageKey }
  | { kind: "error"; messageKey: MessageKey };

export function mapActionErrorOutcome(
  err: unknown,
  action?: VaultAction,
): ActionErrorOutcome {
  if (err instanceof ApiError) {
    if (err.status === 0) {
      return { kind: "error", messageKey: "vault.detail.submitOffline" };
    }
    if (err.status === 403) {
      if (action === "extend_deadline") {
        return { kind: "error", messageKey: "vault.detail.submitForbiddenCreator" };
      }
      return { kind: "error", messageKey: "vault.detail.submitForbidden" };
    }
    if (err.status === 409) {
      const code = `${err.code ?? ""} ${err.serverError ?? ""} ${err.message}`.toLowerCase();
      if (
        action === "extend_deadline" ||
        code.includes("revision") ||
        code.includes("stale")
      ) {
        return { kind: "conflict", messageKey: "vault.detail.submitConflict" };
      }
      if (code.includes("already_cancelled") || code.includes("already cancelled")) {
        return { kind: "error", messageKey: "vault.detail.submitAlreadyCancelled" };
      }
      return { kind: "error", messageKey: "vault.detail.submitSettled" };
    }
  }
  return { kind: "error", messageKey: "vault.detail.submitFailed" };
}

export function mapActionErrorKey(err: unknown, action?: VaultAction): MessageKey {
  return mapActionErrorOutcome(err, action).messageKey;
}

/** English compatibility wrapper for existing non-React consumers. */
export function mapActionError(err: unknown, action?: VaultAction): string {
  return en[mapActionErrorKey(err, action)];
}
