import { afterEach, describe, expect, it, vi } from "vitest";
import { apiUpdateVault, parseApiVault, toVault, type ApiVault } from "../api";
import { logger } from "../../utils/logger";

const valid: ApiVault = {
  id: "vault-1",
  name: "Vault 1",
  creator: "GCREATOR",
  amount: "100",
  status: "active",
  startDate: "2026-10-01T00:00:00.000Z",
  endDate: "2026-12-01T00:00:00.000Z",
  verifier: "GVERIFIER",
  successDestination: "GSUCCESS",
  failureDestination: "GFAILURE",
  createdAt: "2026-10-01T00:00:00.000Z",
  updatedAt: "2026-10-01T00:00:00.000Z",
  milestones: [
    {
      id: "m-1",
      title: "Milestone 1",
      amount: "50",
      dueDate: "2026-11-01T00:00:00.000Z",
      status: "pending",
    },
  ],
};

afterEach(() => {
  vi.restoreAllMocks();
});

describe("toVault defensive conversion", () => {
  it("uses 0 and warns with the vault id when amount is not finite", () => {
    const warnSpy = vi.spyOn(logger, "warn").mockImplementation(() => {});
    const baseline = toVault(valid);
    const vault = toVault({ ...valid, amount: "abc" });

    expect(vault.amount).toBe(0);
    expect(vault.rawAmount).toBe("abc");
    expect({ ...vault, amount: baseline.amount, rawAmount: baseline.rawAmount }).toEqual(baseline);
    expect(warnSpy).toHaveBeenCalledTimes(1);
    expect(warnSpy).toHaveBeenCalledWith(
      expect.stringContaining(valid.id),
      expect.objectContaining({ vaultId: valid.id }),
    );
  });

  it("returns an empty milestones array when milestones is undefined", () => {
    const vault = toVault({ ...valid, milestones: undefined as never });

    expect(vault.milestones).toEqual([]);
  });

  it("does not render NaN USDC for a non-numeric milestone amount", () => {
    const vault = toVault({
      ...valid,
      milestones: [{ ...valid.milestones[0], amount: "abc" }],
    });

    expect(vault.milestones[0].description).not.toContain("NaN");
    expect(vault.milestones[0].description).toContain("0.00 USDC");
  });

  it("carries the server revision through parseApiVault and toVault", () => {
    const parsed = parseApiVault({ ...valid, revision: "rev-42" });
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;

    expect(parsed.value.revision).toBe("rev-42");
    expect(toVault(parsed.value).revision).toBe("rev-42");
  });

  it("falls back to updatedAt when server revision is omitted", () => {
    const parsed = parseApiVault(valid);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;

    expect(parsed.value.revision).toBeUndefined();
    expect(toVault(parsed.value).revision).toBe(valid.updatedAt);
  });

  it("rejects a non-string revision in parseApiVault", () => {
    const parsed = parseApiVault({ ...valid, revision: 123 });
    expect(parsed.ok).toBe(false);
  });

  it("apiUpdateVault sends PATCH with X-Vault-Revision and returns parsed vault", async () => {
    vi.stubEnv("VITE_API", "https://api.example.test/api");
    const nextEndDate = "2026-12-15T00:00:00.000Z";
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({
        data: { ...valid, endDate: nextEndDate, revision: "rev-43" },
      }),
    });
    vi.stubGlobal("fetch", fetchMock);

    try {
      const updated = await apiUpdateVault(valid.id, "rev-42", {
        endDate: nextEndDate,
      });

      expect(fetchMock).toHaveBeenCalledTimes(1);
      const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
      expect(url).toBe("https://api.example.test/api/vaults/vault-1");
      expect(init.method).toBe("PATCH");
      expect((init.headers as Record<string, string>)["X-Vault-Revision"]).toBe("rev-42");
      expect(JSON.parse(String(init.body))).toEqual({ endDate: nextEndDate });
      expect(updated.deadline).toBe(nextEndDate);
      expect(updated.revision).toBe("rev-43");
    } finally {
      vi.unstubAllEnvs();
      vi.unstubAllGlobals();
    }
  });
});
