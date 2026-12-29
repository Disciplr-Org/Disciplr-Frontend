import { act, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useConnectivityStore } from "../../services/connectivity";
import type { Vault } from "../../types/vault";
import { logger } from "../../utils/logger";
import { useDashboardData } from "../useDashboardData";

const listVaults = vi.fn();
const getStats = vi.fn();
const listTransactionsForVaults = vi.fn();

vi.mock("../../services/vaultService", () => ({
  listVaults: (...a: unknown[]) => listVaults(...a),
  getStats: (...a: unknown[]) => getStats(...a),
  listTransactionsForVaults: (...a: unknown[]) => listTransactionsForVaults(...a),
}));

vi.mock("../../services/api", () => ({
  isApiEnabled: () => true,
}));

const mkVault = (id: string, name: string, creator: string): Vault =>
  ({
    id,
    name,
    status: "active",
    amount: 500,
    currency: "USDC",
    createdAt: "2026-01-01T00:00:00.000Z",
    deadline: "2099-12-01T00:00:00.000Z",
    creatorAddress: creator,
    verifierAddress: "NOBODY",
    milestones: [],
    transactions: [],
  }) as Vault;

describe("useDashboardData", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useConnectivityStore.getState().reset();
    getStats.mockResolvedValue({ totalLocked: 500, active: 1 });
    listTransactionsForVaults.mockResolvedValue([]);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("transitions from loading to error when listVaults rejects, then recovers to data on connectivity recovery", async () => {
    const vault = mkVault("1", "Alpha Vault", "ADDR_A");

    // First attempt rejects (created + all calls)
    listVaults.mockRejectedValueOnce(new Error("Network failure"));
    listVaults.mockRejectedValueOnce(new Error("Network failure"));

    useConnectivityStore.getState().setStatus("api-down");

    const { result } = renderHook(() => useDashboardData("ADDR_A"));

    expect(result.current.loading).toBe(true);
    expect(result.current.status).toBe("loading");

    await waitFor(() => {
      expect(result.current.error).toBe(true);
    });
    expect(result.current.status).toBe("error");
    expect(result.current.loading).toBe(false);
    expect(result.current.statsError).toBe(false);
    expect(result.current.data.vaults).toEqual([]);

    // Next attempt succeeds
    listVaults.mockImplementation(async (filter?: { creator?: string }) =>
      filter?.creator ? [vault] : [vault],
    );

    act(() => {
      useConnectivityStore.getState().setStatus("online");
    });

    await waitFor(() => {
      expect(result.current.status).toBe("data");
    });
    expect(result.current.loading).toBe(false);
    expect(result.current.error).toBe(false);
    expect(result.current.statsError).toBe(false);
    expect(result.current.data.vaults).toHaveLength(1);
    expect(result.current.data.vaults[0].name).toBe("Alpha Vault");
  });

  it("does not fetch when address is null", () => {
    const { result } = renderHook(() => useDashboardData(null));
    expect(result.current.loading).toBe(true);
    expect(result.current.statsError).toBe(false);
    expect(result.current.data.vaults).toEqual([]);
    expect(listVaults).not.toHaveBeenCalled();
    expect(getStats).not.toHaveBeenCalled();
  });

  it("surfaces statsError and logs a warning without addresses while still loading vaults, activity, and deadlines", async () => {
    const warnSpy = vi.spyOn(logger, "warn").mockImplementation(() => {});
    const vault: Vault = {
      ...mkVault("1", "Alpha Vault", "ADDR_A"),
      milestones: [
        {
          id: "m1",
          title: "Ship MVP",
          description: "Deploy release",
          status: "pending",
        },
      ],
    };
    listVaults.mockResolvedValue([vault]);
    listTransactionsForVaults.mockResolvedValue([
      {
        id: "tx-1",
        type: "create",
        vaultId: "1",
        amount: 500,
        timestamp: "2026-01-01T00:00:00.000Z",
      },
    ]);
    getStats.mockRejectedValueOnce(new Error("stats down"));

    const { result } = renderHook(() => useDashboardData("ADDR_A"));

    await waitFor(() => {
      expect(result.current.status).toBe("data");
      expect(result.current.statsError).toBe(true);
    });

    expect(result.current.error).toBe(false);
    expect(result.current.data.stats).toBeNull();
    expect(result.current.data.vaults).toHaveLength(1);
    expect(result.current.data.activity).toHaveLength(1);
    expect(result.current.data.deadlines).toHaveLength(1);

    expect(warnSpy).toHaveBeenCalledWith("[dashboard] stats_load_failed", {
      code: "unavailable",
      attempt: 1,
    });
    expect(JSON.stringify(warnSpy.mock.calls)).not.toContain("ADDR_A");
  });

  it("retryStats refetches only getStats and clears statsError on success", async () => {
    const vault = mkVault("1", "Alpha Vault", "ADDR_A");
    listVaults.mockResolvedValue([vault]);
    getStats.mockRejectedValueOnce(new Error("stats down"));

    const { result } = renderHook(() => useDashboardData("ADDR_A"));

    await waitFor(() => {
      expect(result.current.status).toBe("data");
      expect(result.current.statsError).toBe(true);
    });

    const listCallsBefore = listVaults.mock.calls.length;
    getStats.mockResolvedValueOnce({ totalLocked: 500, active: 1 });

    act(() => {
      result.current.retryStats();
    });

    await waitFor(() => {
      expect(result.current.statsError).toBe(false);
      expect(result.current.data.stats).toEqual({ totalLocked: 500, active: 1 });
    });

    expect(getStats).toHaveBeenCalledTimes(2);
    expect(listVaults.mock.calls.length).toBe(listCallsBefore);
  });

  it("ignores a slow stats response or failure for a previous wallet after a switch", async () => {
    const vaultA = mkVault("1", "Alpha Vault", "ADDR_A");
    const vaultB = mkVault("2", "Beta Vault", "ADDR_B");
    listVaults.mockImplementation(async (filter?: { creator?: string }) => {
      if (filter?.creator === "ADDR_A") return [vaultA];
      if (filter?.creator === "ADDR_B") return [vaultB];
      return [vaultA, vaultB];
    });

    let resolveOldStats!: (v: { totalLocked: number; active: number }) => void;
    let rejectOldStats!: (err: Error) => void;
    let callIdx = 0;
    getStats.mockImplementation(({ creator }: { creator: string }) => {
      if (creator === "ADDR_A") {
        callIdx += 1;
        return new Promise((resolve, reject) => {
          if (callIdx === 1) {
            resolveOldStats = resolve;
          } else {
            rejectOldStats = reject;
          }
        });
      }
      return Promise.resolve({ totalLocked: 200, active: 2 });
    });

    const { result, rerender } = renderHook(
      ({ addr }: { addr: string | null }) => useDashboardData(addr),
      { initialProps: { addr: "ADDR_A" } },
    );

    rerender({ addr: "ADDR_B" });

    await waitFor(() => {
      expect(result.current.status).toBe("data");
      expect(result.current.data.stats).toEqual({ totalLocked: 200, active: 2 });
    });

    // Late resolution for ADDR_A must not overwrite ADDR_B stats.
    await act(async () => {
      resolveOldStats({ totalLocked: 9999, active: 99 });
    });
    expect(result.current.data.stats).toEqual({ totalLocked: 200, active: 2 });
    expect(result.current.statsError).toBe(false);

    // Switch back to ADDR_A (pending), then immediately to ADDR_B; late rejection must not set statsError.
    rerender({ addr: "ADDR_A" });
    rerender({ addr: "ADDR_B" });

    await waitFor(() => {
      expect(result.current.data.stats).toEqual({ totalLocked: 200, active: 2 });
    });

    await act(async () => {
      rejectOldStats(new Error("late failure"));
    });
    expect(result.current.statsError).toBe(false);
    expect(result.current.data.stats).toEqual({ totalLocked: 200, active: 2 });
  });
});
