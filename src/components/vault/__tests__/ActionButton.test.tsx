import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { translate } from "@/i18n/translate";
import { useConnectivityStore } from "@/services/connectivity";
import { WRITES_BLOCKED_HINT_ID } from "@/hooks/useWritesBlocked";
import type { VaultAction, VaultActionAuth } from "@/utils/vaultState";
import { ActionButton } from "../ActionButton";

const ALLOWED: VaultActionAuth = { allowed: true, reasons: [] };

function deny(...reasons: VaultActionAuth["reasons"]): VaultActionAuth {
  return { allowed: false, reasons };
}

interface RenderOptions {
  action?: VaultAction;
  auth?: VaultActionAuth;
  disabled?: boolean;
  label?: string;
}

function renderButton({
  action = "cancel_vault",
  auth = ALLOWED,
  disabled,
  label = "Cancel Vault",
}: RenderOptions = {}) {
  const onClick = vi.fn();
  const view = render(
    <ActionButton
      label={label}
      action={action}
      color="var(--danger)"
      auth={auth}
      disabled={disabled}
      onClick={onClick}
    />
  );
  return { onClick, ...view };
}

describe("ActionButton", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    act(() => useConnectivityStore.getState().reset());
  });

  afterEach(() => {
    act(() => useConnectivityStore.getState().reset());
    vi.unstubAllEnvs();
  });

  it("renders an enabled button for an allowed action", () => {
    renderButton();

    const button = screen.getByRole("button", { name: "Cancel Vault" });
    expect(button).toBeEnabled();
    expect(button).toHaveAttribute("aria-disabled", "false");
    expect(button).not.toHaveAttribute("aria-describedby");
  });

  it("disables a denied action and shows its reason", () => {
    renderButton({ auth: deny("verifier-only") });

    const button = screen.getByRole("button", { name: "Cancel Vault" });
    expect(button).toBeDisabled();
    expect(button).toHaveAttribute("aria-disabled", "true");
    expect(
      screen.getByText(
        translate("en", "vault.detail.deny.verifier-only", {
          action: translate("en", "vault.detail.actionLabel.cancel_vault"),
        })
      )
    ).toBeInTheDocument();
  });

  it("shows only the first deny reason when several apply", () => {
    renderButton({ auth: deny("wallet-required", "offline") });

    expect(
      screen.getByText(translate("en", "vault.detail.deny.wallet-required"))
    ).toBeInTheDocument();
    expect(
      screen.queryByText(translate("en", "vault.detail.deny.offline"))
    ).not.toBeInTheDocument();
  });

  it("does not call onClick for a denied action", () => {
    const { onClick } = renderButton({ auth: deny("verifier-only") });

    fireEvent.click(screen.getByRole("button", { name: "Cancel Vault" }));

    expect(onClick).not.toHaveBeenCalled();
  });

  it("respects the disabled prop even when the action is allowed", () => {
    const { onClick } = renderButton({ disabled: true });

    const button = screen.getByRole("button", { name: "Cancel Vault" });
    expect(button).toBeDisabled();
    expect(button).toHaveAttribute("aria-disabled", "true");
    // Reasons stay hidden: the action itself is authorized.
    expect(screen.queryByText(/not authorized/i)).not.toBeInTheDocument();

    fireEvent.click(button);
    expect(onClick).not.toHaveBeenCalled();
  });

  it("calls onClick once when an allowed action is clicked", async () => {
    const user = userEvent.setup();
    const { onClick } = renderButton();

    await user.click(screen.getByRole("button", { name: "Cancel Vault" }));

    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it("renders the reason for each authorization action label", () => {
    const { rerender, onClick } = renderButton({
      action: "validate_milestone",
      label: "Validate Milestone",
      auth: deny("creator-or-verifier"),
    });
    expect(
      screen.getByText(
        translate("en", "vault.detail.deny.creator-or-verifier", {
          action: translate("en", "vault.detail.actionLabel.validate_milestone"),
        })
      )
    ).toBeInTheDocument();

    rerender(
      <ActionButton
        label="Extend Deadline"
        action="extend_deadline"
        color="var(--warning)"
        auth={deny("no-pending-milestone")}
        onClick={onClick}
      />
    );
    expect(
      screen.getByText(translate("en", "vault.detail.deny.no-pending-milestone"))
    ).toBeInTheDocument();
  });

  it("hides the reason while the action is allowed", () => {
    renderButton({ auth: { allowed: true, reasons: ["verifier-only"] } });

    expect(
      screen.getByRole("button", { name: "Cancel Vault" })
    ).toBeEnabled();
    expect(screen.queryByText(/not authorized/i)).not.toBeInTheDocument();
  });

  it("renders no reason text when a denial carries no reasons", () => {
    renderButton({ auth: deny() });

    const button = screen.getByRole("button", { name: "Cancel Vault" });
    expect(button).toBeDisabled();
    expect(button.parentElement?.textContent).toBe("Cancel Vault");
  });

  it("disables the button and announces the hint when writes are blocked", () => {
    vi.stubEnv("VITE_API", "https://api.disciplr.test");
    act(() => useConnectivityStore.getState().setStatus("offline"));

    renderButton();

    const button = screen.getByRole("button", { name: "Cancel Vault" });
    expect(button).toBeDisabled();
    expect(button).toHaveAttribute("aria-disabled", "true");
    expect(button).toHaveAttribute("aria-describedby", WRITES_BLOCKED_HINT_ID);
  });
});
