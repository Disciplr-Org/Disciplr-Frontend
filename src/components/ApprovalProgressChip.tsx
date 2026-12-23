import { Text } from './Text';
import { useApprovalStatus } from '../hooks/useApprovalStatus';

interface ApprovalProgressChipProps {
  vaultId?: string;
  milestoneId?: string;
}

/**
 * Compact "N of M approvals" chip for verifier queue rows. Renders nothing
 * for single-approver milestones or when the API is disabled.
 */
export function ApprovalProgressChip({ vaultId, milestoneId }: ApprovalProgressChipProps) {
  const { approvalStatus } = useApprovalStatus(vaultId, milestoneId);

  if (!approvalStatus || approvalStatus.approvalThreshold <= 1) return null;

  const label = `${approvalStatus.approvedCount} of ${approvalStatus.approvalThreshold} approvals`;

  return (
    <span
      data-testid="approval-progress-chip"
      title={`${label}${approvalStatus.isApproved ? ' (approved)' : ''}`}
      className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium"
      style={{
        background: approvalStatus.isApproved ? 'var(--success-transparent)' : 'var(--accent-transparent)',
        color: approvalStatus.isApproved ? 'var(--success)' : 'var(--accent)',
      }}
    >
      <Text role="caption" as="span">{label}</Text>
    </span>
  );
}

export default ApprovalProgressChip;
