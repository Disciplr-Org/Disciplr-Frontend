import type { MutableRefObject } from "react";
import { Text } from "../Text";
import { EvidenceUpload } from "../EvidenceUpload";
import {
  MilestonesSection,
  type MilestoneFormRow,
} from "../CreateVaultSections";
import type {
  CreateVaultErrors,
  CreateVaultMilestoneInput,
} from "../../utils/vaultValidation";

export type MilestonesProps = {
  milestones: MilestoneFormRow[];
  milestoneErrors?: CreateVaultErrors["milestones"];
  milestoneTitleRefs: MutableRefObject<Record<string, HTMLInputElement | null>>;
  milestoneCriteriaRefs: MutableRefObject<Record<string, HTMLInputElement | null>>;
  onMilestoneUpdate: (
    id: string,
    field: keyof CreateVaultMilestoneInput,
    value: string,
  ) => void;
  onMilestoneMove: (id: string, direction: "up" | "down") => void;
  onMilestoneRemove: (id: string) => void;
  onMilestoneAdd: () => void;
  evidenceUrl: string;
  onEvidenceChange: (value: string | undefined) => void;
  showApiEvidenceNote: boolean;
};

export function Milestones({
  milestones,
  milestoneErrors,
  milestoneTitleRefs,
  milestoneCriteriaRefs,
  onMilestoneUpdate,
  onMilestoneMove,
  onMilestoneRemove,
  onMilestoneAdd,
  evidenceUrl,
  onEvidenceChange,
  showApiEvidenceNote,
}: MilestonesProps) {
  return (
    <>
      <MilestonesSection
        milestones={milestones}
        errors={milestoneErrors}
        titleRefs={milestoneTitleRefs}
        criteriaRefs={milestoneCriteriaRefs}
        onUpdate={onMilestoneUpdate}
        onMove={onMilestoneMove}
        onRemove={onMilestoneRemove}
        onAdd={onMilestoneAdd}
      />
      <EvidenceUpload value={evidenceUrl} onChange={onEvidenceChange} />
      {showApiEvidenceNote && (
        <Text
          role="caption"
          as="p"
          data-testid="evidence-api-note"
          className="create-vault-muted create-vault-api-note"
        >
          Evidence links aren't saved by the API yet
        </Text>
      )}
    </>
  );
}

export default Milestones;
