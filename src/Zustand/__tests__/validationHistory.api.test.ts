import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const ALICE = "GALICEWALLET000000000000000000000000000000000000000000000001";
const BOB = "GBOBWALLET000000000000000000000000000000000000000000000000002";

const apiResponse = (data: unknown, status = 200) => ({
  ok: status >= 200 && status < 300,
  status,
  json: async () => ({ data }),
});

const apiVault = (overrides: Record<string, unknown>) => ({
  id: "vault-1",
  name: "Vault One",
  creator: "GCREATOR",
  amount: "2000",
  status: "active",
  startDate: "2026-01-01T00:00:00.000Z",
  endDate: "2026-12-31T00:00:00.000Z",
  verifier: ALICE,
  successDestination: "GSUCCESS",
  failureDestination: "GFAILURE",
  createdAt: "2026-01-01T00:00:00.000Z",
  updatedAt: "2026-01-02T00:00:00.000Z",
  milestones: [],
  ...overrides,
});

const aliceVault = apiVault({
  id: "vault-alice",
  name: "Alice Vault",
  verifier: ALICE,
  milestones: [
    {
      id: "m-alice",
      title: "Alice milestone",
      amount: "1000",
      dueDate: "2026-06-01",
      status: "completed",
    },
  ],
});

const bobVault = apiVault({
  id: "vault-bob",
  name: "Bob Vault",
  verifier: BOB,
  milestones: [
    {
      id: "m-bob",
      title: "Bob milestone",
      amount: "1000",
      dueDate: "2026-05-01",
      status: "failed",
    },
  ],
});

const activity = [
  {
    id: "tx-validate-alice",
    type: "validate",
    vaultId: "vault-alice",
    amount: "1000",
    status: "confirmed",
    hash: "0xalice",
    memo: "Validated milestone: Alice milestone",
    createdAt: "2026-06-02T10:00:00.000Z",
  },
  {
    id: "tx-redirect-bob",
    type: "redirect",
    vaultId: "vault-bob",
    amount: "1000",
    status: "confirmed",
    hash: "0xbob",
    memo: "Funds redirected for vault: Bob Vault",
    createdAt: "2026-05-02T10:00:00.000Z",
  },
];

describe("validation history — API mode", () => {
  let fetchMock: ReturnType<typeof vi.fn>;
  let storeModule: typeof import("../Store");
  let sessionModule: typeof import("../sessionBoundary");
  let queryCacheModule: typeof import("../../services/queryCache");

  beforeEach(async () => {
    vi.stubEnv("VITE_API", "https://api.test/api");
    fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    vi.resetModules();
    queryCacheModule = await import("../../services/queryCache");
    sessionModule = await import("../sessionBoundary");
    storeModule = await import("../Store");
    queryCacheModule.clearCache();
    sessionModule.__resetSessionForTests();
    fetchMock.mockImplementation((url: string, init?: RequestInit) => {
      const u = String(url);
      if (u.endsWith("/transactions")) return Promise.resolve(apiResponse(activity));
      if (u.endsWith("/vaults")) return Promise.resolve(apiResponse([aliceVault, bobVault]));
      if (init?.method === "POST") return Promise.resolve(apiResponse({}));
      return Promise.resolve(apiResponse({}));
    });
  });

  afterEach(() => {
    sessionModule.__resetSessionForTests();
    queryCacheModule.clearCache();
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it("starts with an empty history in API mode instead of the fixture", () => {
    const state = storeModule.useVerifierStore.getState();
    expect(state.validationHistory).toEqual([]);
    expect(state.historyStatus).toBe("idle");
  });

  it("keeps the fixture history in offline mode", async () => {
    vi.stubEnv("VITE_API", "");
    vi.resetModules();
    const offlineStore = await import("../Store");
    const state = offlineStore.useVerifierStore.getState();
    expect(state.validationHistory.map((task) => task.id)).toEqual(["v-099"]);
    expect(state.historyStatus).toBe("ready");

    await offlineStore.useVerifierStore.getState().loadHistory();
    expect(offlineStore.useVerifierStore.getState().validationHistory.map((task) => task.id)).toEqual(["v-099"]);
  });

  it("loads only the connected wallet's history and clears it on wallet switch", async () => {
    const { useVerifierStore } = storeModule;
    sessionModule.__setSessionForTests({ address: ALICE, network: "TESTNET" });

    await useVerifierStore.getState().loadHistory();

    expect(useVerifierStore.getState().historyStatus).toBe("ready");
    expect(useVerifierStore.getState().validationHistory.map((task) => task.id)).toEqual([
      "vault-alice:m-alice",
    ]);
    expect(useVerifierStore.getState().validationHistory[0]).toMatchObject({
      status: "approved",
      txHash: "0xalice",
      decidedAt: "2026-06-02T10:00:00.000Z",
    });

    sessionModule.__setSessionForTests({ address: BOB, network: "TESTNET" });
    expect(useVerifierStore.getState().validationHistory).toEqual([]);

    await useVerifierStore.getState().loadHistory();
    expect(useVerifierStore.getState().validationHistory.map((task) => task.id)).toEqual([
      "vault-bob:m-bob",
    ]);
    expect(useVerifierStore.getState().validationHistory[0].status).toBe("rejected");
  });

  it("shows a local decision immediately and deduplicates the server copy", async () => {
    const { useVerifierStore } = storeModule;
    sessionModule.__setSessionForTests({ address: ALICE, network: "TESTNET" });

    useVerifierStore.setState({
      pendingValidations: [
        {
          id: "vault-alice:m-alice",
          vaultId: "vault-alice",
          milestoneId: "m-alice",
          vaultName: "Alice Vault",
          owner: "GCREATOR",
          amount: "1,000 USDC",
          deadline: "2026-06-01",
          status: "pending",
          milestone: "Alice milestone",
          assignedVerifier: ALICE,
        },
      ],
      validationHistory: [],
    });

    await useVerifierStore.getState().approveValidation("vault-alice:m-alice", "local note");

    expect(useVerifierStore.getState().validationHistory).toHaveLength(1);
    expect(useVerifierStore.getState().validationHistory[0]).toMatchObject({
      id: "vault-alice:m-alice",
      status: "approved",
      notes: "local note",
    });

    await useVerifierStore.getState().loadHistory({ force: true });

    const history = useVerifierStore.getState().validationHistory;
    expect(history).toHaveLength(1);
    expect(history[0]).toMatchObject({
      id: "vault-alice:m-alice",
      status: "approved",
      notes: "local note",
    });
    expect(history[0].decidedAt).toBeTruthy();
  });

  it("surfaces an error status when the history request fails", async () => {
    const { useVerifierStore } = storeModule;
    sessionModule.__setSessionForTests({ address: ALICE, network: "TESTNET" });
    fetchMock.mockImplementation(() =>
      Promise.resolve({
        ok: false,
        status: 400,
        json: async () => ({ error: "History unavailable" }),
      }),
    );

    await useVerifierStore.getState().loadHistory();

    const state = useVerifierStore.getState();
    expect(state.historyStatus).toBe("error");
    expect(state.historyError).toContain("History unavailable");
    expect(state.validationHistory).toEqual([]);
  });
});
