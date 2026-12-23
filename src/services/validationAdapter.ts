import type { ApiMilestone, ApiVault } from "./api";
import type { ValidationTask } from "../Zustand/Store";
import { formatUsdc } from "../utils/format";

const PENDING_MILESTONE_STATUSES = new Set([
  "pending",
  "pending_validation",
  "submitted",
  "in_review",
]);

export function isPendingApiMilestone(milestone: ApiMilestone): boolean {
  return PENDING_MILESTONE_STATUSES.has(milestone.status.trim().toLowerCase());
}

export function mapApiMilestoneToValidationTask(
  vault: ApiVault,
  milestone: ApiMilestone,
): ValidationTask {
  let amount = milestone.amount;
  try {
    amount = formatUsdc(milestone.amount);
  } catch {
    amount = milestone.amount;
  }
  return {
    id: `${vault.id}:${milestone.id}`,
    vaultId: vault.id,
    milestoneId: milestone.id,
    vaultName: vault.name?.trim() || `Vault ${vault.id}`,
    owner: vault.creator,
    amount: `${amount} USDC`,
    deadline: milestone.dueDate,
    status: "pending",
    milestone: milestone.title,
    ...(vault.verifier ? { assignedVerifier: vault.verifier } : {}),
  };
}

export function mapApiVaultsToValidationTasks(vaults: ApiVault[]): ValidationTask[] {
  return vaults.flatMap((vault) =>
    vault.milestones
      .filter(isPendingApiMilestone)
      .map((milestone) => mapApiMilestoneToValidationTask(vault, milestone)),
  );
}

/** Minimal activity shape needed to enrich history rows (matches VaultActivityRecord). */
export interface HistoryActivityRecord {
  type: string;
  vaultId?: string;
  timestamp: Date | string;
  hash?: string;
  memo?: string;
}

type HistoryDecision = "approved" | "rejected";

function historyDecisionForStatus(status: unknown): HistoryDecision | null {
  if (typeof status !== "string") return null;
  switch (status.trim().toLowerCase()) {
    case "validated":
    case "completed":
      return "approved";
    case "failed":
      return "rejected";
    default:
      return null;
  }
}

function timestampMs(value: Date | string): number {
  const ms = value instanceof Date ? value.getTime() : Date.parse(value);
  return Number.isFinite(ms) ? ms : 0;
}

function formatAmount(raw: string): string {
  try {
    return `${formatUsdc(raw)} USDC`;
  } catch {
    return `${raw} USDC`;
  }
}

/**
 * Derive a verifier's decision history from API vaults and activity records.
 *
 * Only vaults assigned to `verifier` are included. Milestones in a decided
 * state (validated/completed -> approved, failed -> rejected) become history
 * rows; other states are skipped. Decision timestamps and tx hashes are joined
 * from validate (approve) and redirect (reject) activity records for the vault,
 * preferring records whose memo mentions the milestone title.
 */
export function mapApiVaultsToValidationHistory(
  vaults: ApiVault[],
  activity: HistoryActivityRecord[],
  verifier: string,
): ValidationTask[] {
  const wallet = typeof verifier === "string" ? verifier.trim() : "";
  if (!wallet) return [];

  const rows: ValidationTask[] = [];

  for (const vault of vaults) {
    if (typeof vault.verifier !== "string" || vault.verifier.trim() !== wallet) continue;

    for (const milestone of vault.milestones) {
      const decision = historyDecisionForStatus(milestone.status);
      if (!decision) continue;

      const expectedActivityType = decision === "approved" ? "validate" : "redirect";
      const candidates = activity
        .filter(
          (record) =>
            record.vaultId === vault.id &&
            String(record.type ?? "").trim().toLowerCase() === expectedActivityType,
        )
        .sort((a, b) => timestampMs(b.timestamp) - timestampMs(a.timestamp));
      const matching =
        candidates.find(
          (record) =>
            typeof record.memo === "string" && record.memo.includes(milestone.title),
        ) ?? candidates[0];

      const decidedAt = matching ? matching.timestamp : undefined;
      const decidedAtIso =
        decidedAt instanceof Date
          ? Number.isFinite(decidedAt.getTime())
            ? decidedAt.toISOString()
            : undefined
          : typeof decidedAt === "string" && decidedAt.trim().length > 0
            ? decidedAt
            : undefined;

      rows.push({
        id: `${vault.id}:${milestone.id}`,
        vaultId: vault.id,
        milestoneId: milestone.id,
        vaultName: vault.name?.trim() || `Vault ${vault.id}`,
        owner: vault.creator,
        amount: formatAmount(milestone.amount),
        deadline: milestone.dueDate,
        status: decision,
        milestone: milestone.title,
        assignedVerifier: vault.verifier,
        ...(decidedAtIso ? { decidedAt: decidedAtIso } : {}),
        ...(matching?.hash ? { txHash: matching.hash } : {}),
      });
    }
  }

  return rows.sort((a, b) => {
    const aTime = a.decidedAt ? Date.parse(a.decidedAt) : 0;
    const bTime = b.decidedAt ? Date.parse(b.decidedAt) : 0;
    return (Number.isFinite(bTime) ? bTime : 0) - (Number.isFinite(aTime) ? aTime : 0);
  });
}
