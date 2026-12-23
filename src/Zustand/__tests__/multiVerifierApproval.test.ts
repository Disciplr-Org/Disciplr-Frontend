import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useVerifierStore, type ValidationTask } from "../Store";
import { getApprovalStatus } from "../../services/vaultService";
import { clearCache } from "../../services/queryCache";

const apiResponse = (data: unknown, status = 200) => ({
  ok: status >= 200 && status < 300,
  status,
  json: async () => ({ data }),
});

const approvalPayload = (approvedCount: number, approvalThreshold: number) => ({
  milestone: { id: "m-1", vaultId: "vault-1", approvalThreshold },
  approvalStatus: {
    approvedCount,
    approvalThreshold,
    isApproved: approvedCount >= approvalThreshold,
    approvals: Array.from({ length: approvedCount }, (_, i) => `GAPPROVER${i}`),
  },
});

const task = (id: string): ValidationTask => ({
  id,
  vaultName: "Multi Verifier Vault",
  owner: "GOWNER",
  amount: "1,000 USDC",
  deadline: "2026-06-01",
  status: "pending",
  milestone: "Milestone 1",
  vaultId: "vault-1",
  milestoneId: "m-1",
  assignedVerifier: "GVERIFIER",
});

describe("verifier store — multi-verifier approvals", () => {
  let fetchMock: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    vi.stubEnv("VITE_API", "https://api.test/api");
    fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    clearCache();
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    clearCache();
  });

  it("posts to /approve when the milestone threshold is greater than 1", async () => {
    useVerifierStore.setState({ pendingValidations: [task("multi-3")], validationHistory: [] });
    fetchMock
      .mockResolvedValueOnce(apiResponse(approvalPayload(0, 3)))
      .mockResolvedValueOnce(apiResponse({ approvalStatus: approvalPayload(1, 3) }, 201));

    await useVerifierStore.getState().approveValidation("multi-3", "first approval");

    const urls = fetchMock.mock.calls.map(([url]) => String(url));
    expect(urls[0]).toBe("https://api.test/api/vaults/vault-1/milestones/m-1/approval-status");
    expect(urls[1]).toBe("https://api.test/api/vaults/vault-1/milestones/m-1/approve");
    expect(JSON.parse(String((fetchMock.mock.calls[1][1] as RequestInit).body))).toMatchObject({
      verifier: "GVERIFIER",
      approvalStatus: "approved",
      notes: "first approval",
    });
  });

  it("keeps the existing /validate path when the milestone threshold is 1", async () => {
    useVerifierStore.setState({ pendingValidations: [task("single-1")], validationHistory: [] });
    fetchMock
      .mockResolvedValueOnce(apiResponse(approvalPayload(0, 1)))
      .mockResolvedValueOnce(apiResponse({}));

    await useVerifierStore.getState().approveValidation("single-1", "ok");

    const urls = fetchMock.mock.calls.map(([url]) => String(url));
    expect(urls[0]).toContain("/approval-status");
    expect(urls[1]).toBe("https://api.test/api/vaults/vault-1/milestones/m-1/validate");
  });

  it("treats a 409 already-approved response as success", async () => {
    useVerifierStore.setState({ pendingValidations: [task("conflict-409")], validationHistory: [] });
    fetchMock
      .mockResolvedValueOnce(apiResponse(approvalPayload(1, 3)))
      .mockResolvedValueOnce(
        apiResponse({ error: "Verifier has already approved this milestone" }, 409),
      );

    const outcomes = await useVerifierStore.getState().approveValidation("conflict-409", "again");

    expect(outcomes).toEqual([{ id: "conflict-409", ok: true, alreadyApproved: true }]);
    expect(useVerifierStore.getState().pendingValidations.map((t) => t.id)).not.toContain("conflict-409");
  });

  it("invalidates the cached approval status after an approval", async () => {
    useVerifierStore.setState({ pendingValidations: [task("cache-1")], validationHistory: [] });
    fetchMock
      .mockResolvedValueOnce(apiResponse(approvalPayload(0, 2)))
      .mockResolvedValueOnce(apiResponse({}, 201))
      .mockResolvedValueOnce(apiResponse(approvalPayload(1, 2)));

    // Prime the per-milestone cache; the second read is served from cache and
    // the store's threshold check reuses it.
    await getApprovalStatus("vault-1", "m-1");
    await getApprovalStatus("vault-1", "m-1");
    expect(fetchMock).toHaveBeenCalledTimes(1);

    await useVerifierStore.getState().approveValidation("cache-1", "cached");
    expect(fetchMock).toHaveBeenCalledTimes(2);

    const refreshed = await getApprovalStatus("vault-1", "m-1");
    expect(refreshed?.approvedCount).toBe(1);
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });
});
