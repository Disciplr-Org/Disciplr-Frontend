import { act, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useConnectivityStore } from "../../services/connectivity";
import type { Vault } from "../../types/vault";
import * as dashboardParse from "../../utils/dashboardParse";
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
    expect(result.current.data.vaults).toHaveLength(1);
    expect(result.current.data.vaults[0].name).toBe("Alpha Vault");
  });

  it("does not fetch when address is null", () => {
    const { result } = renderHook(() => useDashboardData(null));
    expect(result.current.loading).toBe(true);
    expect(result.current.data.vaults).toEqual([]);
    expect(listVaults).not.toHaveBeenCalled();
  });

  it("keeps valid vaults, reports rejectedCount for a malformed entry, and logs only a stable code", async () => {
    const warnSpy = vi.spyOn(logger, "warn").mockImplementation(() => {});
    const valid = mkVault("1", "Alpha Vault", "ADDR_A");
    const malformed = {
      ...mkVault("bad-vault-99", "Broken Vault", "ADDR_A"),
      amount: "abc",
    } as unknown as Vault;

    listVaults.mockImplementation(async (filter?: { creator?: string }) =>
      filter?.creator === "ADDR_A" ? [valid, malformed] : [valid, malformed],
    );

    const { result } = renderHook(() => useDashboardData("ADDR_A"));

    await waitFor(() => {
      expect(result.current.status).toBe("data");
    });

    expect(result.current.error).toBe(false);
    expect(result.current.data.vaults).toHaveLength(1);
    expect(result.current.data.vaults[0].id).toBe("1");
    expect(result.current.data.fullVaults).toHaveLength(1);
    expect(result.current.data.fullVaults[0].id).toBe("1");
    expect(result.current.data.rejectedCount).toBe(1);

    expect(warnSpy).toHaveBeenCalledWith("[dashboard] vaults_rejected", {
      code: "invalid_response",
    });
    const serialized = JSON.stringify(warnSpy.mock.calls);
    expect(serialized).not.toContain("bad-vault-99");
    expect(serialized).not.toContain("ADDR_A");
  });

  it("enters the retryable error state instead of empty when all vaults are malformed", async () => {
    const errorSpy = vi.spyOn(logger, "error").mockImplementation(() => {});
    const malformed = {
      ...mkVault("bad-vault-1", "Broken Vault", "ADDR_A"),
      amount: "abc",
    } as unknown as Vault;

    listVaults.mockResolvedValue([malformed, null as unknown as Vault]);

    const { result } = renderHook(() => useDashboardData("ADDR_A"));

    await waitFor(() => {
      expect(result.current.status).toBe("error");
    });

    expect(result.current.error).toBe(true);
    expect(result.current.data.vaults).toEqual([]);
    expect(result.current.data.fullVaults).toEqual([]);
    expect(result.current.data.rejectedCount).toBe(0);
    expect(errorSpy).toHaveBeenCalledWith("[dashboard] vault_load_failed", {
      code: "invalid_response",
      attempt: 1,
    });
    const serialized = JSON.stringify(errorSpy.mock.calls);
    expect(serialized).not.toContain("bad-vault-1");
    expect(serialized).not.toContain("ADDR_A");

    // Retry recovers when a valid payload arrives
    const valid = mkVault("1", "Recovered Vault", "ADDR_A");
    listVaults.mockResolvedValue([valid]);

    act(() => {
      result.current.retry();
    });

    await waitFor(() => {
      expect(result.current.status).toBe("data");
    });
    expect(result.current.data.vaults).toHaveLength(1);
    expect(result.current.data.rejectedCount).toBe(0);
  });

  it("treats a non-array payload as an unusable error state", async () => {
    const errorSpy = vi.spyOn(logger, "error").mockImplementation(() => {});
    listVaults.mockResolvedValue({ vaults: [] } as unknown as Vault[]);

    const { result } = renderHook(() => useDashboardData("ADDR_A"));

    await waitFor(() => {
      expect(result.current.status).toBe("error");
    });

    expect(result.current.error).toBe(true);
    expect(errorSpy).toHaveBeenCalledWith("[dashboard] vault_load_failed", {
      code: "invalid_response",
      attempt: 1,
    });
  });

  it("resets rejectedCount when switching wallets", async () => {
    vi.spyOn(logger, "warn").mockImplementation(() => {});
    const validA = mkVault("1", "Alpha Vault", "ADDR_A");
    const malformedA = {
      ...mkVault("bad-1", "Broken Vault", "ADDR_A"),
      amount: "abc",
    } as unknown as Vault;
    const validB = mkVault("2", "Beta Vault", "ADDR_B");

    let resolveB!: (v: Vault[]) => void;
    listVaults.mockImplementation((filter?: { creator?: string }) => {
      if (filter?.creator === "ADDR_A") return Promise.resolve([validA, malformedA]);
      if (filter?.creator === "ADDR_B") return new Promise<Vault[]>((r) => (resolveB = r));
      return Promise.resolve([validA, malformedA, validB]);
    });

    const { result, rerender } = renderHook(
      ({ addr }: { addr: string | null }) => useDashboardData(addr),
      { initialProps: { addr: "ADDR_A" as string | null } },
    );

    await waitFor(() => {
      expect(result.current.status).toBe("data");
    });
    expect(result.current.data.rejectedCount).toBe(1);

    // Switching to ADDR_B immediately gates rejectedCount back to 0 while loading
    rerender({ addr: "ADDR_B" });
    expect(result.current.loading).toBe(true);
    expect(result.current.data.rejectedCount).toBe(0);

    await act(async () => {
      resolveB([validB]);
    });

    await waitFor(() => {
      expect(result.current.status).toBe("data");
    });
    expect(result.current.data.vaults).toHaveLength(1);
    expect(result.current.data.vaults[0].id).toBe("2");
    expect(result.current.data.rejectedCount).toBe(0);
  });

  it("counts previews dropped by toSafePreviews in rejectedCount and errors if all previews are dropped", async () => {
    vi.spyOn(logger, "warn").mockImplementation(() => {});
    vi.spyOn(logger, "error").mockImplementation(() => {});
    const v1 = mkVault("1", "Alpha Vault", "ADDR_A");
    const v2 = mkVault("2", "Beta Vault", "ADDR_A");
    listVaults.mockResolvedValue([v1, v2]);

    const realToSafePreviews = dashboardParse.toSafePreviews;
    const previewSpy = vi
      .spyOn(dashboardParse, "toSafePreviews")
      .mockImplementationOnce((loaded) => realToSafePreviews(loaded.slice(0, 1)))
      .mockImplementationOnce(() => []);

    const { result } = renderHook(() => useDashboardData("ADDR_A"));

    await waitFor(() => {
      expect(result.current.status).toBe("data");
    });
    expect(result.current.data.vaults).toHaveLength(1);
    expect(result.current.data.fullVaults).toHaveLength(1);
    expect(result.current.data.rejectedCount).toBe(1);

    // Retry when toSafePreviews drops every accepted vault -> error state, not empty
    act(() => {
      result.current.retry();
    });

    await waitFor(() => {
      expect(result.current.status).toBe("error");
    });
    expect(result.current.error).toBe(true);
    expect(result.current.data.rejectedCount).toBe(0);
    expect(previewSpy).toHaveBeenCalledTimes(2);
  });
});
