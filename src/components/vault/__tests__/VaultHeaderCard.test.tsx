import type { ComponentProps } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { translate } from "@/i18n/translate";
import { useConnectivityStore } from "@/services/connectivity";
import { MASTER_VAULTS } from "@/fixtures/vaults";
import type { VaultAction, VaultActionAuth } from "@/utils/vaultState";
import { VaultHeaderCard } from "../VaultHeaderCard";

let mockWalletState: {
  address: string | null;
  network: "TESTNET" | "PUBLIC" | null;
  isConnecting: boolean;
  error: string | null;
};

vi.mock("../../../context/WalletContext", async () => {
  const actual = await vi.importActual<
    typeof import("@/context/WalletContext")
  >("../../../context/WalletContext");
  return {
    ...actual,
    useWallet: () => mockWalletState,
  };
});

const CREATOR = MASTER_VAULTS["1"].creatorAddress;
const ALLOWED: VaultActionAuth = { allowed: true, reasons: [] };

function authResults(
  overrides: Partial<Record<VaultAction, VaultActionAuth>> = {}
): Record<VaultAction, VaultActionAuth> {
  return {
    validate_milestone: ALLOWED,
    extend_deadline: ALLOWED,
    cancel_vault: ALLOWED,
    ...overrides,
  };
}

type HeaderProps = ComponentProps<typeof VaultHeaderCard>;

function renderHeader(overrides: Partial<HeaderProps> = {}) {
  const onActionClick = vi.fn();
  const onConnectDemo = vi.fn();

  const view = render(
    <MemoryRouter>
      <VaultHeaderCard
        vault={MASTER_VAULTS["1"]}
        walletAddress={CREATOR}
        walletNetwork="TESTNET"
        isActive
        isVaultActionPending={false}
        authResults={authResults()}
        onActionClick={onActionClick}
        onConnectDemo={onConnectDemo}
        {...overrides}
      />
    </MemoryRouter>
  );

  return { onActionClick, onConnectDemo, ...view };
}

describe("VaultHeaderCard", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    act(() => useConnectivityStore.getState().reset());
    mockWalletState = {
      address: CREATOR,
      network: "TESTNET",
      isConnecting: false,
      error: null,
    };
  });

  afterEach(() => {
    act(() => useConnectivityStore.getState().reset());
    vi.unstubAllEnvs();
  });

  it("renders the vault title, status, amount and authorized actions", () => {
    renderHeader();

    expect(
      screen.getByRole("heading", { level: 1, name: MASTER_VAULTS["1"].name })
    ).toBeInTheDocument();
    expect(
      screen.getAllByText(translate("en", "status.active")).length
    ).toBeGreaterThan(0);
    expect(screen.getByText(/12,500/)).toBeInTheDocument();
    expect(screen.getByText("USDC")).toBeInTheDocument();

    expect(
      screen.getByRole("link", {
        name: translate("en", "vault.detail.duplicate"),
      })
    ).toHaveAttribute("href", "/vaults/create");

    for (const labelKey of [
      "vault.detail.validate",
      "vault.detail.extend",
      "vault.detail.cancel",
    ] as const) {
      expect(
        screen.getByRole("button", { name: translate("en", labelKey) })
      ).toBeEnabled();
    }
  });

  it("calls onActionClick with validate_milestone", async () => {
    const user = userEvent.setup();
    const { onActionClick } = renderHeader();

    await user.click(
      screen.getByRole("button", {
        name: translate("en", "vault.detail.validate"),
      })
    );

    expect(onActionClick).toHaveBeenCalledTimes(1);
    expect(onActionClick).toHaveBeenCalledWith("validate_milestone");
  });

  it("calls onActionClick with extend_deadline", async () => {
    const user = userEvent.setup();
    const { onActionClick } = renderHeader();

    await user.click(
      screen.getByRole("button", {
        name: translate("en", "vault.detail.extend"),
      })
    );

    expect(onActionClick).toHaveBeenCalledTimes(1);
    expect(onActionClick).toHaveBeenCalledWith("extend_deadline");
  });

  it("calls onActionClick with cancel_vault", async () => {
    const user = userEvent.setup();
    const { onActionClick } = renderHeader();

    await user.click(
      screen.getByRole("button", {
        name: translate("en", "vault.detail.cancel"),
      })
    );

    expect(onActionClick).toHaveBeenCalledTimes(1);
    expect(onActionClick).toHaveBeenCalledWith("cancel_vault");
  });

  it("disables a denied action and shows its reason inline", () => {
    renderHeader({
      authResults: authResults({
        cancel_vault: { allowed: false, reasons: ["creator-only"] },
      }),
    });

    const cancelButton = screen.getByRole("button", {
      name: translate("en", "vault.detail.cancel"),
    });
    expect(cancelButton).toBeDisabled();
    expect(cancelButton).toHaveAttribute("aria-disabled", "true");
    expect(
      screen.getByText(
        translate("en", "vault.detail.deny.creator-only", {
          action: translate("en", "vault.detail.actionLabel.cancel_vault"),
        })
      )
    ).toBeInTheDocument();
  });

  it("does not call onActionClick for a denied action", async () => {
    const user = userEvent.setup();
    const { onActionClick } = renderHeader({
      authResults: authResults({
        validate_milestone: { allowed: false, reasons: ["no-pending-milestone"] },
      }),
    });

    await user.click(
      screen.getByRole("button", {
        name: translate("en", "vault.detail.validate"),
      })
    );

    expect(onActionClick).not.toHaveBeenCalled();
  });

  it("surfaces a denied extend before the action is attempted", () => {
    renderHeader({
      authResults: authResults({
        extend_deadline: { allowed: false, reasons: ["wrong-testnet"] },
      }),
    });

    expect(
      screen.getByText(
        translate("en", "vault.detail.limited", {
          reason: translate("en", "vault.detail.deny.wrong-testnet", {
            action: translate("en", "vault.detail.actionLabel.extend_deadline"),
          }),
        })
      )
    ).toBeInTheDocument();
  });

  it("disables every action while a vault action is pending", () => {
    renderHeader({ isVaultActionPending: true });

    for (const labelKey of [
      "vault.detail.validate",
      "vault.detail.extend",
      "vault.detail.cancel",
    ] as const) {
      const button = screen.getByRole("button", {
        name: translate("en", labelKey),
      });
      expect(button).toBeDisabled();
      expect(button).toHaveAttribute("aria-disabled", "true");
    }
  });

  it("shows the demo connect prompt and calls onConnectDemo without a wallet", async () => {
    const user = userEvent.setup();
    mockWalletState = {
      address: null,
      network: null,
      isConnecting: false,
      error: null,
    };
    const { onConnectDemo } = renderHeader({ walletAddress: null });

    expect(screen.getByTestId("vault-connect-cta")).toBeInTheDocument();
    expect(
      screen.getByText(translate("en", "vault.detail.connect"))
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: translate("en", "vault.detail.cancel") })
    ).not.toBeInTheDocument();

    await user.click(
      screen.getByRole("button", { name: translate("en", "vault.detail.demo") })
    );

    expect(onConnectDemo).toHaveBeenCalledTimes(1);
  });

  it("hides the action buttons for a settled vault", () => {
    // VaultDetailContent derives isActive from the status: only active and
    // pending_validation vaults expose actions, so a settled vault renders none.
    renderHeader({ vault: MASTER_VAULTS["2"], isActive: false });

    for (const labelKey of [
      "vault.detail.validate",
      "vault.detail.extend",
      "vault.detail.cancel",
    ] as const) {
      expect(
        screen.queryByRole("button", { name: translate("en", labelKey) })
      ).not.toBeInTheDocument();
    }
    expect(
      screen.queryByRole("link", { name: translate("en", "vault.detail.duplicate") })
    ).toBeInTheDocument();
  });

  it("hides the action buttons when the vault is not active", () => {
    renderHeader({ isActive: false });

    expect(
      screen.queryByRole("button", { name: translate("en", "vault.detail.cancel") })
    ).not.toBeInTheDocument();
  });

  it("offers validate on a pending-validation vault", () => {
    renderHeader({ vault: MASTER_VAULTS["5"] });

    expect(
      screen.getByRole("button", { name: translate("en", "vault.detail.validate") })
    ).toBeEnabled();
  });

  it("hides extend and explains the API deadline in API mode", () => {
    vi.stubEnv("VITE_API", "https://api.disciplr.test");

    renderHeader();

    expect(
      screen.queryByRole("button", { name: translate("en", "vault.detail.extend") })
    ).not.toBeInTheDocument();
    expect(
      screen.getByText(translate("en", "vault.detail.apiDeadline"))
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: translate("en", "vault.detail.cancel") })
    ).toBeInTheDocument();
  });
});
