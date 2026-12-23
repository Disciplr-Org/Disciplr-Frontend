import { Text } from "../Text";
import "../CreateVaultSections.css";
import type { CreateVaultDraft } from "../../utils/createVaultDraft";
import type { CreateVaultPrefillState } from "../../utils/vaultPrefill";

export type DraftBannerProps = {
  prefill?: CreateVaultPrefillState;
  draftOffer: CreateVaultDraft | null;
  onRestoreDraft: () => void;
  onDiscardDraft: () => void;
};

export function DraftBanner({
  prefill,
  draftOffer,
  onRestoreDraft,
  onDiscardDraft,
}: DraftBannerProps) {
  return (
    <>
      {prefill && (
        <div role="status" className="create-vault-prefill-banner">
          <Text role="caption" as="p" className="create-vault-banner-text">
            Duplicating {prefill.sourceVaultName ?? "an existing vault"}.
            Amount and destination addresses are prefilled; choose a fresh
            deadline for this new vault.
          </Text>
        </div>
      )}

      {draftOffer && (
        <div
          role="status"
          data-testid="create-vault-draft-banner"
          className="create-vault-draft-banner"
        >
          <Text role="caption" as="p" className="create-vault-banner-text">
            Restore draft from{" "}
            {new Date(draftOffer.savedAt).toLocaleString()}?
          </Text>
          <div className="create-vault-banner-actions">
            <button
              type="button"
              onClick={onRestoreDraft}
              className="create-vault-primary-btn"
            >
              <Text role="caption" as="span">
                Restore
              </Text>
            </button>
            <button
              type="button"
              onClick={onDiscardDraft}
              className="create-vault-secondary-btn"
            >
              <Text role="caption" as="span">
                Discard
              </Text>
            </button>
          </div>
        </div>
      )}
    </>
  );
}

export default DraftBanner;
