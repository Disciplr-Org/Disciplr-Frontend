// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { ExtendDeadlineModal } from "../ExtendDeadlineModal";
import VaultDetail from "../../../pages/VaultDetail";
import { clearCache } from "../../../services/queryCache";
import * as vaultService from "../../../services/vaultService";
import { fromUtcIsoToLocalInput, toUtcIso } from "../../../utils/format";
import { ACCOUNT_A, ACCOUNT_B, CONTRACT_ADDRESS } from "../../../__tests__/fixtures/stellarAddresses";
import type { Vault } from "../../../types/vault";

let mockWalletState: {
  address: string | null;
  network: "TESTNET" | "PUBLIC" | null;
  isConnecting: boolean;
  connectDemo: () => void;
  sessionStatus: "resolving" | "authenticated" | "anonymous";
} = {
  address: ACCOUNT_A,
  network: "TESTNET",
  isConnecting: false,
  connectDemo: vi.fn(),
  sessionStatus: "authenticated",
};

vi.mock("../../../context/WalletContext", async () => {
  const actual = await vi.importActual("../../../context/WalletContext");
  return {
    ...actual,
    useWallet: () => mockWalletState,
  };
});

function makeVault(overrides: Partial<Vault> = {}): Vault {
  return {
    id: "vault-ext-1",
    name: "Extend Test Vault",
    status: "active",
    amount: 500,
    currency: "USDC",
    createdAt: "2026-10-01T00:00:00.000Z",
    deadline: "2026-12-01T12:00:00.000Z",
    creatorAddress: ACCOUNT_A,
    verifierAddress: ACCOUNT_B,
    successAddress: ACCOUNT_A,
    failureAddress: ACCOUNT_B,
    contractAddress: CONTRACT_ADDRESS,
    revision: "rev-1",
    milestones: [
      {
        id: "m-1",
        title: "Ship Beta",
        description: "250 USDC",
        criteria: "Ship Beta",
        status: "validated",
        validatedAt: "2026-10-15T00:00:00.000Z",
        dueDate: "2026-12-20T12:00:00.000Z",
      },
      {
        id: "m-2",
        title: "Final Audit",
        description: "250 USDC",
        criteria: "Final Audit",
        status: "pending",
        dueDate: "2026-12-10T12:00:00.000Z",
      },
    ],
    transactions: [],
    ...overrides,
  };
}

function makeRawApiVault(overrides: Record<string, unknown> = {}) {
  return {
    id: "vault-ext-1",
    name: "Extend Test Vault",
    creator: ACCOUNT_A,
    verifier: ACCOUNT_B,
    amount: "500",
    status: "active",
    startDate: "2026-10-01T00:00:00.000Z",
    endDate: "2026-12-01T12:00:00.000Z",
    successDestination: ACCOUNT_A,
    failureDestination: ACCOUNT_B,
    createdAt: "2026-10-01T00:00:00.000Z",
    updatedAt: "2026-10-02T00:00:00.000Z",
    revision: "rev-1",
    milestones: [
      {
        id: "m-1",
        title: "Phase 1",
        amount: "500",
        dueDate: "2026-11-15T12:00:00.000Z",
        status: "pending",
      },
    ],
    activity: [],
    ...overrides,
  };
}

describe("ExtendDeadlineModal", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    clearCache();
    mockWalletState = {
      address: ACCOUNT_A,
      network: "TESTNET",
      isConnecting: false,
      connectDemo: vi.fn(),
      sessionStatus: "authenticated",
    };
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("prefills the picker with current deadline + 7 days", () => {
    const vault = makeVault();
    const expectedLocal = fromUtcIsoToLocalInput("2026-12-08T12:00:00.000Z");

    render(
      <ExtendDeadlineModal
        isOpen
        vault={vault}
        isSubmitting={false}
        error={null}
        isConflict={false}
        onClose={vi.fn()}
        onSubmit={vi.fn()}
        onReload={vi.fn()}
      />,
    );

    const input = screen.getByLabelText(/New deadline/i) as HTMLInputElement;
    expect(input.value).toBe(expectedLocal);
  });

  it("rejects a date before or equal to the current deadline", () => {
    const vault = makeVault();
    const onSubmit = vi.fn();

    render(
      <ExtendDeadlineModal
        isOpen
        vault={vault}
        isSubmitting={false}
        error={null}
        isConflict={false}
        onClose={vi.fn()}
        onSubmit={onSubmit}
        onReload={vi.fn()}
      />,
    );

    const input = screen.getByLabelText(/New deadline/i);
    fireEvent.change(input, {
      target: { value: fromUtcIsoToLocalInput("2026-11-25T12:00:00.000Z") },
    });
    fireEvent.click(screen.getByRole("button", { name: "Extend" }));

    expect(
      screen.getByText(/New deadline must be later than the current deadline/i),
    ).toBeInTheDocument();
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it("rejects a date before a pending milestone due date while ignoring validated milestones", () => {
    const vault = makeVault();
    const onSubmit = vi.fn();

    render(
      <ExtendDeadlineModal
        isOpen
        vault={vault}
        isSubmitting={false}
        error={null}
        isConflict={false}
        onClose={vi.fn()}
        onSubmit={onSubmit}
        onReload={vi.fn()}
      />,
    );

    const input = screen.getByLabelText(/New deadline/i);

    // Later than current deadline (Dec 1) but before pending milestone "Final Audit" (Dec 10)
    fireEvent.change(input, {
      target: { value: fromUtcIsoToLocalInput("2026-12-05T12:00:00.000Z") },
    });
    fireEvent.click(screen.getByRole("button", { name: "Extend" }));

    expect(
      screen.getByText(/New deadline must be later than pending milestone "Final Audit"/i),
    ).toBeInTheDocument();
    expect(onSubmit).not.toHaveBeenCalled();

    // Later than pending milestone (Dec 10) even though earlier than validated milestone (Dec 20)
    const validLocal = fromUtcIsoToLocalInput("2026-12-15T12:00:00.000Z");
    fireEvent.change(input, { target: { value: validLocal } });
    fireEvent.click(screen.getByRole("button", { name: "Extend" }));

    expect(onSubmit).toHaveBeenCalledTimes(1);
    expect(onSubmit).toHaveBeenCalledWith(toUtcIso(validLocal));
  });

  it("sends X-Vault-Revision with the parsed revision and handles 409 conflict reload via getVault", async () => {
    vi.stubEnv("VITE_API", "https://api.example.test/api");

    const getVaultSpy = vi.spyOn(vaultService, "getVault");
    let getCount = 0;
    let patchCount = 0;

    const fetchMock = vi.fn().mockImplementation((url: string, init?: RequestInit) => {
      const urlStr = String(url);
      if (urlStr.endsWith("/timeline")) {
        return Promise.resolve({
          ok: true,
          status: 200,
          json: async () => ({ timeline: [] }),
        });
      }
      if (!init?.method || init.method === "GET") {
        getCount += 1;
        const payload =
          getCount === 1
            ? makeRawApiVault({ revision: "rev-1", endDate: "2026-12-01T12:00:00.000Z" })
            : makeRawApiVault({ revision: "rev-2", endDate: "2026-12-03T12:00:00.000Z" });
        return Promise.resolve({
          ok: true,
          status: 200,
          json: async () => ({ data: payload }),
        });
      }
      if (init.method === "PATCH") {
        patchCount += 1;
        if (patchCount === 1) {
          return Promise.resolve({
            ok: false,
            status: 409,
            json: async () => ({ error: "Stale revision" }),
          });
        }
        const body = JSON.parse(String(init.body)) as { endDate: string };
        return Promise.resolve({
          ok: true,
          status: 200,
          json: async () => ({
            data: makeRawApiVault({ revision: "rev-3", endDate: body.endDate }),
          }),
        });
      }
      return Promise.reject(new Error(`Unexpected request: ${init?.method} ${urlStr}`));
    });
    vi.stubGlobal("fetch", fetchMock);

    render(
      <MemoryRouter initialEntries={["/vaults/vault-ext-1"]}>
        <Routes>
          <Route path="/vaults/:id" element={<VaultDetail />} />
        </Routes>
      </MemoryRouter>,
    );

    // Wait for vault to load in API mode
    await waitFor(() => {
      expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Extend Test Vault");
    });

    // Unsupported demo API note must be gone and Extend Deadline button must be enabled for creator
    expect(
      screen.queryByText(/Extending a deadline is not supported by the demo API/i),
    ).not.toBeInTheDocument();

    const extendBtn = screen.getByRole("button", { name: "Extend Deadline" });
    expect(extendBtn).toBeEnabled();
    fireEvent.click(extendBtn);

    // Dialog opens with prefilled +7 days deadline
    const dialog = screen.getByRole("dialog", { name: "Extend Deadline" });
    expect(dialog).toBeInTheDocument();

    // First submit triggers PATCH with parsed revision "rev-1" and receives mocked 409
    fireEvent.click(screen.getByRole("button", { name: "Extend" }));

    await waitFor(() => {
      expect(screen.getByRole("alert")).toHaveTextContent(
        "This vault changed since you opened it.",
      );
    });

    // Verify first PATCH sent X-Vault-Revision: rev-1 and did NOT silently retry
    const patchCallsAfterConflict = fetchMock.mock.calls.filter(
      ([, init]) => (init as RequestInit | undefined)?.method === "PATCH",
    );
    expect(patchCallsAfterConflict).toHaveLength(1);
    expect(
      ((patchCallsAfterConflict[0][1] as RequestInit).headers as Record<string, string>)[
        "X-Vault-Revision"
      ],
    ).toBe("rev-1");

    // Submit button is disabled while conflicted
    expect(screen.getByRole("button", { name: "Extend" })).toBeDisabled();

    // Click Reload: refetches via getVault and clears conflict state
    const getCallsBeforeReload = getVaultSpy.mock.calls.length;
    fireEvent.click(screen.getByRole("button", { name: "Reload" }));

    await waitFor(() => {
      expect(getVaultSpy.mock.calls.length).toBeGreaterThan(getCallsBeforeReload);
      expect(
        screen.queryByText("This vault changed since you opened it."),
      ).not.toBeInTheDocument();
    });

    // Picker updated to reloaded vault's deadline (Dec 3) + 7 days (Dec 10)
    await waitFor(() => {
      const input = screen.getByLabelText(/New deadline/i) as HTMLInputElement;
      expect(input.value).toBe(fromUtcIsoToLocalInput("2026-12-10T12:00:00.000Z"));
    });

    // Retry submit now sends the fresh revision "rev-2" and closes the modal
    fireEvent.click(screen.getByRole("button", { name: "Extend" }));

    await waitFor(() => {
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    });

    const allPatchCalls = fetchMock.mock.calls.filter(
      ([, init]) => (init as RequestInit | undefined)?.method === "PATCH",
    );
    expect(allPatchCalls).toHaveLength(2);
    expect(
      ((allPatchCalls[1][1] as RequestInit).headers as Record<string, string>)["X-Vault-Revision"],
    ).toBe("rev-2");
  });
});
