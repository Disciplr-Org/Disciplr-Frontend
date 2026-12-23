import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const {
  mockSubmitValidation,
  mockListPendingValidations,
  mockListValidationHistory,
  mockInvalidateValidationHistoryCache,
} = vi.hoisted(() => ({
  mockSubmitValidation: vi.fn(),
  mockListPendingValidations: vi.fn(),
  mockListValidationHistory: vi.fn(),
  mockInvalidateValidationHistoryCache: vi.fn(),
}));

vi.mock("../../services/vaultService", () => ({
  submitValidation: mockSubmitValidation,
  listPendingValidations: mockListPendingValidations,
  listValidationHistory: mockListValidationHistory,
  invalidateValidationHistoryCache: mockInvalidateValidationHistoryCache,
}));

import { useVerifierStore, type ValidationTask } from "../Store";
import { __resetSessionForTests, __setSessionForTests } from "../sessionBoundary";

const task = (id: string, extra: Partial<ValidationTask> = {}): ValidationTask => ({
  id,
  vaultName: `Vault ${id}`,
  owner: "0xowner",
  amount: "1,000 USDC",
  deadline: "2026-06-01",
  status: "pending",
  milestone: `Milestone ${id}`,
  ...extra,
});

describe("verifier store — API mode", () => {
  beforeEach(() => {
    vi.stubEnv("VITE_API", "https://api.test/api");
    mockSubmitValidation.mockReset();
    mockListPendingValidations.mockReset();
    mockListValidationHistory.mockReset();
    mockInvalidateValidationHistoryCache.mockReset();
    mockSubmitValidation.mockResolvedValue(undefined);
    mockListPendingValidations.mockResolvedValue([]);
    mockListValidationHistory.mockResolvedValue([]);
    __resetSessionForTests();
    useVerifierStore.setState({
      pendingValidations: [
        task("a", { vaultId: "vault-a", milestoneId: "m-a" }),
        task("b", { vaultId: "vault-b", milestoneId: "m-b" }),
        task("c", { vaultId: "vault-c", milestoneId: "m-c" }),
      ],
      validationHistory: [],
    });
  });

  afterEach(() => {
    __resetSessionForTests();
    vi.unstubAllEnvs();
    vi.resetModules();
  });

  it("starts with empty history in API mode (no fixture flash)", async () => {
    vi.resetModules();
    const fresh = await import("../Store");

    expect(fresh.useVerifierStore.getState().validationHistory).toEqual([]);
    expect(fresh.useVerifierStore.getState().historyStatus).toBe("idle");
  });

  it("loads history for the connected wallet and deduplicates local decisions", async () => {
    __setSessionForTests({ address: "GVERIFIER", network: "TESTNET" });
    useVerifierStore.setState({
      validationHistory: [
        task("vault-1:m-1", { status: "approved", notes: "local note", decidedAt: "2026-03-02T09:00:00.000Z" }),
      ],
    });
    mockListValidationHistory.mockResolvedValueOnce([
      task("vault-1:m-1", {
        status: "approved",
        decidedAt: "2026-03-02T10:00:00.000Z",
        txHash: "0xvalidate",
      }),
      task("vault-1:m-2", { status: "rejected", decidedAt: "2026-04-02T11:00:00.000Z" }),
    ]);

    await useVerifierStore.getState().loadHistory();

    expect(mockListValidationHistory).toHaveBeenCalledWith("GVERIFIER", undefined);
    const state = useVerifierStore.getState();
    expect(state.historyStatus).toBe("ready");
    expect(state.validationHistory).toHaveLength(2);
    expect(state.validationHistory[0]).toMatchObject({
      id: "vault-1:m-1",
      notes: "local note",
      txHash: "0xvalidate",
    });
  });

  it("stores an error when history loading fails", async () => {
    __setSessionForTests({ address: "GVERIFIER", network: "TESTNET" });
    mockListValidationHistory.mockRejectedValueOnce(new Error("history unavailable"));

    await useVerifierStore.getState().loadHistory();

    const state = useVerifierStore.getState();
    expect(state.historyStatus).toBe("error");
    expect(state.historyError).toBe("history unavailable");
  });

  it("clears history when the connected wallet changes", async () => {
    __setSessionForTests({ address: "GVERIFIER", network: "TESTNET" });
    useVerifierStore.setState({
      validationHistory: [task("vault-1:m-1", { status: "approved" })],
      historyStatus: "ready",
    });

    __setSessionForTests({ address: "GOTHER", network: "TESTNET" });

    expect(useVerifierStore.getState().validationHistory).toEqual([]);
    expect(useVerifierStore.getState().historyStatus).toBe("idle");
  });

  it("invalidates cached history after submitting decisions", async () => {
    __setSessionForTests({ address: "GVERIFIER", network: "TESTNET" });

    await useVerifierStore.getState().batchApprove(["a"], "note");

    expect(mockInvalidateValidationHistoryCache).toHaveBeenCalledWith("GVERIFIER");
  });

  it("loads the queue from the API and honours force", async () => {
    mockListPendingValidations
      .mockResolvedValueOnce([task("api-1")])
      .mockResolvedValueOnce([task("api-2")]);

    await useVerifierStore.getState().loadQueue();
    expect(mockListPendingValidations).toHaveBeenLastCalledWith(undefined);
    expect(useVerifierStore.getState().pendingValidations.map((item) => item.id)).toEqual(["api-1"]);

    await useVerifierStore.getState().loadQueue({ force: true });
    expect(mockListPendingValidations).toHaveBeenLastCalledWith({ force: true });
    expect(useVerifierStore.getState().pendingValidations.map((item) => item.id)).toEqual(["api-2"]);
  });

  it("returns per-item outcomes and rolls back only failed batch decisions", async () => {
    mockSubmitValidation.mockImplementation((input: { id: string }) =>
      input.id === "b" ? Promise.reject(new Error("HTTP 409 Conflict")) : Promise.resolve(),
    );

    const outcomes = await useVerifierStore.getState().batchApprove(["a", "b"], "note");

    expect(outcomes).toEqual([
      { id: "a", ok: true },
      { id: "b", ok: false, error: "HTTP 409 Conflict" },
    ]);
    const state = useVerifierStore.getState();
    expect(state.pendingValidations.map((item) => item.id)).toEqual(["b", "c"]);
    expect(state.pendingValidations[0]).toMatchObject({ id: "b", status: "pending" });
    expect(state.pendingValidations[0].decidedAt).toBeUndefined();
    expect(state.validationHistory.map((item) => item.id)).toEqual(["a"]);
    expect(mockSubmitValidation).toHaveBeenCalledTimes(2);
    expect(mockSubmitValidation).toHaveBeenCalledWith({
      id: "a",
      vaultId: "vault-a",
      milestoneId: "m-a",
      decision: "approve",
      notes: "note",
      verifier: undefined,
    });
  });

  it("throws and restores state when a single decision fails", async () => {
    mockSubmitValidation.mockRejectedValueOnce(new Error("network down"));

    await expect(useVerifierStore.getState().approveValidation("a", "note")).rejects.toThrow(
      "network down",
    );

    const state = useVerifierStore.getState();
    expect(state.pendingValidations.map((item) => item.id)).toEqual(["a", "b", "c"]);
    expect(state.validationHistory).toEqual([]);
  });

  it("does not submit a task twice for concurrent confirm clicks", async () => {
    let resolveSubmit!: () => void;
    mockSubmitValidation.mockImplementation(
      () =>
        new Promise<void>((resolve) => {
          resolveSubmit = resolve;
        }),
    );
    useVerifierStore.setState({ pendingValidations: [task("a")], validationHistory: [] });

    const first = useVerifierStore.getState().approveValidation("a", "note");
    const second = useVerifierStore.getState().approveValidation("a", "note");

    await Promise.resolve();
    expect(mockSubmitValidation).toHaveBeenCalledTimes(1);
    resolveSubmit();
    await Promise.all([first, second]);
    expect(useVerifierStore.getState().validationHistory.map((item) => item.id)).toEqual(["a"]);
  });

  it("ignores a queued task that is already in history after recovery reload", async () => {
    useVerifierStore.setState({
      pendingValidations: [task("a", { vaultId: "vault-a", milestoneId: "m-a" })],
      validationHistory: [task("a", { status: "approved" })],
    });

    const outcomes = await useVerifierStore.getState().batchApprove(["a"], "note");

    expect(outcomes).toEqual([]);
    expect(mockSubmitValidation).not.toHaveBeenCalled();
    expect(useVerifierStore.getState().validationHistory).toHaveLength(1);
  });

  it("keeps the synchronous fixture behaviour when the API is unset", async () => {
    vi.stubEnv("VITE_API", "");

    await useVerifierStore.getState().batchApprove(["a"], "offline");

    expect(mockSubmitValidation).not.toHaveBeenCalled();
    expect(useVerifierStore.getState().validationHistory.map((item) => item.id)).toEqual(["a"]);
  });
});
