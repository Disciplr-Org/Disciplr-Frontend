import type { RefObject } from "react";
import { Field } from "../Field";
import { AmountDeadlineSection } from "../CreateVaultSections";
import type { DeadlinePreset } from "../../utils/deadlinePresets";

export type BasicsProps = {
  name: string;
  nameError?: string;
  nameRef: RefObject<HTMLInputElement>;
  onNameChange: (value: string) => void;
  amount: string;
  amountError?: string;
  amountRef: RefObject<HTMLInputElement>;
  balance?: string | null;
  amountExceedsBalance: boolean;
  deadline: string;
  deadlineError?: string;
  deadlineRef: RefObject<HTMLInputElement>;
  selectedPreset: DeadlinePreset | null;
  onAmountChange: (value: string) => void;
  onDeadlineChange: (value: string) => void;
  onPresetSelect: (preset: DeadlinePreset) => void;
};

export function Basics({
  name,
  nameError,
  nameRef,
  onNameChange,
  amount,
  amountError,
  amountRef,
  balance,
  amountExceedsBalance,
  deadline,
  deadlineError,
  deadlineRef,
  selectedPreset,
  onAmountChange,
  onDeadlineChange,
  onPresetSelect,
}: BasicsProps) {
  return (
    <>
      <Field
        ref={nameRef}
        id="create-vault-name"
        label="Vault name"
        type="text"
        value={name}
        onChange={(e) => onNameChange(e.target.value)}
        placeholder="Website redesign"
        maxLength={80}
        error={nameError}
        required
      />
      <AmountDeadlineSection
        amount={amount}
        amountError={amountError}
        amountRef={amountRef}
        balance={balance}
        amountExceedsBalance={amountExceedsBalance}
        deadline={deadline}
        deadlineError={deadlineError}
        deadlineRef={deadlineRef}
        selectedPreset={selectedPreset}
        onAmountChange={onAmountChange}
        onDeadlineChange={onDeadlineChange}
        onPresetSelect={onPresetSelect}
      />
    </>
  );
}

export default Basics;
