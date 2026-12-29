import { useEffect, useState, type FormEvent } from "react";
import { AlertTriangle, RefreshCw, X } from "lucide-react";
import { Modal } from "../Modal";
import { Field } from "../Field";
import { Text } from "../Text";
import { useLocale, useT } from "../../i18n";
import {
  formatDateTime,
  fromUtcIsoToLocalInput,
  toUtcIso,
} from "../../utils/format";
import {
  useWritesBlocked,
  WRITES_BLOCKED_MODAL_HINT_ID,
} from "../../hooks/useWritesBlocked";
import type { Vault } from "../../types/vault";

const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;

/**
 * Computes the default prefill value (current deadline + 7 days) formatted for
 * `<input type="datetime-local">`.
 */
function getDefaultExtendedDeadlineLocal(currentDeadline: string): string {
  const currentMs = Date.parse(currentDeadline);
  if (!Number.isFinite(currentMs)) return "";
  return fromUtcIsoToLocalInput(new Date(currentMs + SEVEN_DAYS_MS).toISOString());
}

type ExtendDeadlineValidationError =
  | { code: "required" }
  | { code: "before_current" }
  | { code: "before_milestone"; milestoneTitle: string; dueDate: string };

/**
 * Validates a local datetime input value against the vault's current deadline
 * and every pending milestone's due date.
 */
function validateExtendedDeadline(
  localDateTimeValue: string,
  vault: Pick<Vault, "deadline" | "milestones">,
): { ok: true; iso: string } | { ok: false; error: ExtendDeadlineValidationError } {
  const iso = toUtcIso(localDateTimeValue);
  if (!iso) {
    return { ok: false, error: { code: "required" } };
  }
  const newMs = Date.parse(iso);
  if (!Number.isFinite(newMs)) {
    return { ok: false, error: { code: "required" } };
  }

  const currentMs = Date.parse(vault.deadline);
  if (Number.isFinite(currentMs) && newMs <= currentMs) {
    return { ok: false, error: { code: "before_current" } };
  }

  let blockingMilestone: { title: string; dueDate: string; dueMs: number } | null = null;
  for (const milestone of vault.milestones) {
    if (milestone.status !== "pending" || !milestone.dueDate) continue;
    const dueMs = Date.parse(milestone.dueDate);
    if (!Number.isFinite(dueMs)) continue;
    if (newMs <= dueMs && (!blockingMilestone || dueMs > blockingMilestone.dueMs)) {
      blockingMilestone = {
        title: milestone.title,
        dueDate: milestone.dueDate,
        dueMs,
      };
    }
  }

  if (blockingMilestone) {
    return {
      ok: false,
      error: {
        code: "before_milestone",
        milestoneTitle: blockingMilestone.title,
        dueDate: blockingMilestone.dueDate,
      },
    };
  }

  return { ok: true, iso };
}

export interface ExtendDeadlineModalProps {
  isOpen: boolean;
  vault: Vault;
  isSubmitting: boolean;
  isReloading?: boolean;
  error: string | null;
  isConflict: boolean;
  onClose: () => void;
  onSubmit: (newDeadlineIso: string) => void | Promise<void>;
  onReload: () => void | Promise<void>;
}

export function ExtendDeadlineModal({
  isOpen,
  vault,
  isSubmitting,
  isReloading = false,
  error,
  isConflict,
  onClose,
  onSubmit,
  onReload,
}: ExtendDeadlineModalProps) {
  const t = useT();
  const { locale } = useLocale();
  const { blocked, reason } = useWritesBlocked();
  const [localValue, setLocalValue] = useState(() =>
    getDefaultExtendedDeadlineLocal(vault.deadline),
  );
  const [hasInteracted, setHasInteracted] = useState(false);

  // Reset the picker whenever the modal opens or the vault is reloaded with a
  // fresh deadline/revision so the user retries against the latest state.
  useEffect(() => {
    if (isOpen) {
      setLocalValue(getDefaultExtendedDeadlineLocal(vault.deadline));
      setHasInteracted(false);
    }
  }, [isOpen, vault.id, vault.deadline, vault.revision]);

  const isBusy = isSubmitting || isReloading;

  const handleClose = () => {
    if (isBusy) return;
    onClose();
  };

  const validation = validateExtendedDeadline(localValue, vault);
  const formatValidationError = (err: ExtendDeadlineValidationError): string => {
    switch (err.code) {
      case "required":
        return t("vault.detail.extendErrorRequired");
      case "before_current":
        return t("vault.detail.extendErrorBeforeCurrent");
      case "before_milestone":
        return t("vault.detail.extendErrorBeforeMilestone", {
          title: err.milestoneTitle,
        });
    }
  };

  const fieldError =
    hasInteracted && !validation.ok
      ? formatValidationError(validation.error)
      : undefined;

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (isBusy || blocked || isConflict) return;
    setHasInteracted(true);
    const result = validateExtendedDeadline(localValue, vault);
    if (!result.ok) return;
    void onSubmit(result.iso);
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={handleClose}
      ariaLabelledBy="extend-deadline-modal-title"
      overlayClassName="fixed inset-0 z-[var(--z-index-modal)] flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm"
      contentClassName="modal-content-default rounded-xl max-w-lg w-full overflow-hidden flex flex-col"
    >
      <div className="px-6 py-4 border-b border-[var(--border)] flex justify-between items-center bg-[var(--surface)]">
        <Text
          role="title"
          as="h2"
          id="extend-deadline-modal-title"
          className="text-[var(--text)]"
        >
          {t("vault.detail.extend")}
        </Text>
        <button
          type="button"
          onClick={handleClose}
          disabled={isBusy}
          className="p-2 text-[var(--muted)] hover:text-[var(--text)] hover:bg-[var(--hover)] transition-colors rounded-full disabled:opacity-50 disabled:cursor-not-allowed"
          aria-label={t("common.closeModal")}
        >
          <X size={20} />
        </button>
      </div>

      <form onSubmit={handleSubmit} noValidate>
        <div className="px-6 py-6 flex flex-col gap-5 overflow-y-auto max-h-[70vh]">
          <Text role="body" as="p" className="text-[var(--muted)] m-0">
            {t("vault.detail.extendCurrentDeadline", {
              date: formatDateTime(vault.deadline, undefined, locale),
            })}
          </Text>

          {isConflict && (
            <div
              role="alert"
              aria-live="assertive"
              className="rounded-lg border px-4 py-3 flex flex-col gap-3"
              style={{
                borderColor: "var(--warning)",
                background: "var(--warning-transparent)",
                color: "var(--warning-text)",
              }}
            >
              <div className="flex items-start gap-2">
                <AlertTriangle size={18} className="flex-shrink-0 mt-0.5" aria-hidden="true" />
                <Text role="body" as="p" className="m-0 text-sm font-medium">
                  {error || t("vault.detail.submitConflict")}
                </Text>
              </div>
              <div>
                <button
                  type="button"
                  onClick={() => void onReload()}
                  disabled={isBusy}
                  className="inline-flex items-center gap-2 px-3 py-1.5 text-sm font-semibold rounded-lg border transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                  style={{
                    borderColor: "var(--warning)",
                    color: "var(--warning-text)",
                    background: "var(--surface)",
                  }}
                >
                  <RefreshCw size={14} aria-hidden="true" />
                  {isReloading ? t("vault.detail.reloading") : t("vault.detail.reload")}
                </button>
              </div>
            </div>
          )}

          {!isConflict && error && (
            <div
              role="alert"
              aria-live="polite"
              className="rounded border px-4 py-3 text-sm"
              style={{
                borderColor: "var(--danger)",
                color: "var(--danger)",
                background: "var(--danger-transparent)",
              }}
            >
              {error}
            </div>
          )}

          <Field
            type="datetime-local"
            label={t("vault.detail.extendNewDeadlineLabel")}
            value={localValue}
            onChange={(event) => {
              setLocalValue(event.target.value);
              setHasInteracted(true);
            }}
            hint={t("vault.detail.extendHint")}
            error={fieldError}
            disabled={isBusy || isConflict}
            required
          />
        </div>

        <div className="px-6 py-4 border-t border-[var(--border)] bg-[var(--surface)] flex justify-end items-center gap-3">
          {blocked && (
            <Text
              role="caption"
              as="p"
              id={WRITES_BLOCKED_MODAL_HINT_ID}
              className="text-sm text-[var(--danger-text)] mr-auto m-0"
            >
              {reason}
            </Text>
          )}
          <button
            type="button"
            onClick={handleClose}
            disabled={isBusy}
            className="px-4 py-2 text-sm font-medium text-[var(--muted)] hover:text-[var(--text)] hover:bg-[var(--hover)] rounded-lg transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {t("common.cancel")}
          </button>
          <button
            type="submit"
            disabled={blocked || isBusy || isConflict}
            aria-describedby={blocked ? WRITES_BLOCKED_MODAL_HINT_ID : undefined}
            className="px-6 py-2 text-sm font-bold rounded-lg transition-all shadow-md active:scale-95 disabled:opacity-50 disabled:cursor-not-allowed disabled:active:scale-100"
            style={{
              background: "var(--warning)",
              color: "var(--accent-fg)",
            }}
          >
            {isSubmitting ? t("common.submitting") : t("vault.detail.confirmExtend")}
          </button>
        </div>
      </form>
    </Modal>
  );
}
