// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from "vitest";
import { renderHook, act } from "@testing-library/react";
import { useVaultActions } from "../useVaultActions";
import { ApiError } from "../../services/api";
import { submitVaultAction } from "../../services/vaultService";
import { MASTER_VAULTS } from "../../fixtures/vaults";

vi.mock("../../services/vaultService", () => ({
  submitVaultAction: vi.fn(),
}));

const mockSubmitVaultAction = vi.mocked(submitVaultAction);

describe("useVaultActions", () => {
  const vault = MASTER_VAULTS["1"];

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("sets isVaultActionPending while in flight and ignores a second validate click", async () => {
    let resolveSubmit!: () => void;
    mockSubmitVaultAction.mockImplementation(
      () =>
        new Promise<void>((resolve) => {
          resolveSubmit = resolve;
        }),
    );

    const onChanged = vi.fn();
    const { result } = renderHook(() =>
      useVaultActions(vault, {
        walletAddress: vault.verifierAddress,
        walletNetwork: "TESTNET",
        onChanged,
      }),
    );

    expect(result.current.isVaultActionPending).toBe(false);

    act(() => {
      result.current.handleActionClick("validate_milestone");
    });
    expect(result.current.activeAction).toBe("validate_milestone");

    let firstConfirmPromise!: Promise<void>;
    act(() => {
      firstConfirmPromise = result.current.handleActionConfirm();
    });

    expect(result.current.isVaultActionPending).toBe(true);
    expect(mockSubmitVaultAction).toHaveBeenCalledTimes(1);

    // Attempting a second validate click / confirm while pending is ignored
    act(() => {
      result.current.handleActionClick("validate_milestone");
    });
    await act(async () => {
      await result.current.handleActionConfirm();
    });
    expect(mockSubmitVaultAction).toHaveBeenCalledTimes(1);

    await act(async () => {
      resolveSubmit();
      await firstConfirmPromise;
    });

    expect(result.current.isVaultActionPending).toBe(false);
    expect(result.current.activeAction).toBeNull();
    expect(onChanged).toHaveBeenCalledTimes(1);
  });

  it("describes creator cancellation as returning funds to the creator", async () => {
    const { VAULT_ACTION_CONFIG } = await import("../useVaultActions");
    const { en } = await import("../../i18n");
    const message = en[VAULT_ACTION_CONFIG.cancel_vault.message];

    expect(message).toMatch(/returned to you as the vault creator/i);
    expect(message).not.toMatch(/failure destination/i);
  });

  it("submits extend_deadline with the vault revision and refreshes on success", async () => {
    mockSubmitVaultAction.mockResolvedValueOnce(undefined);
    const onChanged = vi.fn();
    const versionedVault = { ...vault, revision: "rev-7" };
    const newDeadline = "2027-01-15T12:00:00.000Z";

    const { result } = renderHook(() =>
      useVaultActions(versionedVault, {
        walletAddress: versionedVault.creatorAddress,
        walletNetwork: "TESTNET",
        onChanged,
      }),
    );

    act(() => {
      result.current.handleActionClick("extend_deadline");
    });

    await act(async () => {
      await result.current.handleExtendDeadlineConfirm(newDeadline);
    });

    expect(mockSubmitVaultAction).toHaveBeenCalledWith(
      "extend_deadline",
      versionedVault.id,
      versionedVault.creatorAddress,
      { newDeadline, revision: "rev-7" },
    );
    expect(result.current.activeAction).toBeNull();
    expect(result.current.actionConflict).toBe(false);
    expect(onChanged).toHaveBeenCalledTimes(1);
  });

  it("surfaces a typed conflict state on 409 and reloads when requested", async () => {
    mockSubmitVaultAction.mockRejectedValueOnce(new ApiError("Stale revision", 409));
    const onChanged = vi.fn().mockResolvedValue(undefined);
    const versionedVault = { ...vault, revision: "rev-stale" };

    const { result } = renderHook(() =>
      useVaultActions(versionedVault, {
        walletAddress: versionedVault.creatorAddress,
        walletNetwork: "TESTNET",
        onChanged,
      }),
    );

    act(() => {
      result.current.handleActionClick("extend_deadline");
    });

    await act(async () => {
      await result.current.handleExtendDeadlineConfirm("2027-01-15T12:00:00.000Z");
    });

    expect(result.current.activeAction).toBe("extend_deadline");
    expect(result.current.actionConflict).toBe(true);
    expect(result.current.actionError).toBe("This vault changed since you opened it.");
    expect(onChanged).not.toHaveBeenCalled();

    await act(async () => {
      await result.current.handleConflictReload();
    });

    expect(onChanged).toHaveBeenCalledTimes(1);
    expect(result.current.actionConflict).toBe(false);
    expect(result.current.actionError).toBeNull();
    expect(result.current.activeAction).toBe("extend_deadline");
  });
});
