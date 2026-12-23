import { describe, expect, it } from "vitest";
import type { ApiVault } from "../api";
import {
  isPendingApiMilestone,
  mapApiMilestoneToValidationTask,
  mapApiVaultsToValidationHistory,
  mapApiVaultsToValidationTasks,
} from "../validationAdapter";
import { formatUsdc } from "../../utils/format";

const vault: ApiVault = {
  id: "vault-1",
  name: "API Vault",
  creator: "GOWNER",
  amount: "5000",
  status: "active",
  startDate: "2026-01-01T00:00:00.000Z",
  endDate: "2026-12-31T00:00:00.000Z",
  verifier: "GVERIFIER",
  successDestination: "GSUCCESS",
  failureDestination: "GFAILURE",
  createdAt: "2026-01-01T00:00:00.000Z",
  updatedAt: "2026-01-02T00:00:00.000Z",
  milestones: [
    {
      id: "milestone-1",
      title: "Ship release",
      amount: "2500",
      dueDate: "2026-06-01",
      status: "pending",
    },
    {
      id: "milestone-2",
      title: "Completed work",
      amount: "2500",
      dueDate: "2026-05-01",
      status: "completed",
    },
    {
      id: "milestone-3",
      title: "Under review",
      amount: "2500",
      dueDate: "2026-07-01",
      status: "pending_validation",
    },
  ],
};

describe("validationAdapter", () => {
  it("maps a pending API milestone state to a ValidationTask", () => {
    expect(mapApiMilestoneToValidationTask(vault, vault.milestones[0])).toEqual({
      id: "vault-1:milestone-1",
      vaultId: "vault-1",
      milestoneId: "milestone-1",
      vaultName: "API Vault",
      owner: "GOWNER",
      amount: `${formatUsdc("2500")} USDC`,
      deadline: "2026-06-01",
      status: "pending",
      milestone: "Ship release",
      assignedVerifier: "GVERIFIER",
    });
  });

  it("only maps pending milestone states across all vaults", () => {
    const tasks = mapApiVaultsToValidationTasks([vault]);

    expect(tasks.map((task) => task.id)).toEqual([
      "vault-1:milestone-1",
      "vault-1:milestone-3",
    ]);
    expect(isPendingApiMilestone(vault.milestones[1])).toBe(false);
  });

  it("falls back to a generated vault name when the API omits one", () => {
    const task = mapApiMilestoneToValidationTask(
      { ...vault, name: "   " },
      vault.milestones[0],
    );

    expect(task.vaultName).toBe("Vault vault-1");
  });
});

describe("mapApiVaultsToValidationHistory", () => {
  const historyVault: ApiVault = {
    ...vault,
    id: "vault-h",
    name: "History Vault",
    verifier: "GVERIFIER",
    milestones: [
      { id: "m-approved", title: "Ship release", amount: "1000", dueDate: "2026-06-01", status: "validated" },
      { id: "m-rejected", title: "Audit", amount: "1000", dueDate: "2026-05-01", status: "failed" },
      { id: "m-completed", title: "Docs", amount: "500", dueDate: "2026-04-01", status: "completed" },
      { id: "m-pending", title: "Pending work", amount: "500", dueDate: "2026-07-01", status: "pending" },
      { id: "m-review", title: "In review", amount: "500", dueDate: "2026-07-01", status: "pending_validation" },
    ],
  };

  const otherVerifierVault: ApiVault = {
    ...historyVault,
    id: "vault-other",
    verifier: "GOTHER",
    milestones: [
      { id: "m-other", title: "Someone else", amount: "1000", dueDate: "2026-06-01", status: "validated" },
    ],
  };

  const activity = [
    {
      type: "validate",
      vaultId: "vault-h",
      timestamp: new Date("2026-06-02T10:00:00.000Z"),
      hash: "0xvalidate1",
      memo: "Validated milestone: Ship release",
    },
    {
      type: "redirect",
      vaultId: "vault-h",
      timestamp: new Date("2026-05-02T10:00:00.000Z"),
      hash: "0xredirect1",
      memo: "Funds redirected for vault: History Vault",
    },
    {
      type: "validate",
      vaultId: "vault-other",
      timestamp: new Date("2026-06-03T10:00:00.000Z"),
      hash: "0xother",
      memo: "Validated milestone: Someone else",
    },
  ];

  it("returns only milestones verified by the given address", () => {
    const rows = mapApiVaultsToValidationHistory(
      [historyVault, otherVerifierVault],
      activity,
      "GVERIFIER",
    );

    expect(rows.map((row) => row.id)).toEqual([
      "vault-h:m-approved",
      "vault-h:m-completed",
      "vault-h:m-rejected",
    ]);
    expect(rows.every((row) => row.assignedVerifier === "GVERIFIER")).toBe(true);
  });

  it("derives approve/reject from milestone status and joins activity timestamps and hashes", () => {
    const rows = mapApiVaultsToValidationHistory([historyVault], activity, "GVERIFIER");
    const approved = rows.find((row) => row.id === "vault-h:m-approved");
    const rejected = rows.find((row) => row.id === "vault-h:m-rejected");
    const completed = rows.find((row) => row.id === "vault-h:m-completed");

    expect(approved).toMatchObject({
      status: "approved",
      vaultName: "History Vault",
      milestone: "Ship release",
      decidedAt: "2026-06-02T10:00:00.000Z",
      txHash: "0xvalidate1",
      vaultId: "vault-h",
      milestoneId: "m-approved",
    });
    expect(rejected).toMatchObject({
      status: "rejected",
      decidedAt: "2026-05-02T10:00:00.000Z",
      txHash: "0xredirect1",
    });
    expect(completed?.status).toBe("approved");
  });

  it("returns an empty history for an empty verifier address", () => {
    expect(mapApiVaultsToValidationHistory([historyVault], activity, "  ")).toEqual([]);
  });
});
