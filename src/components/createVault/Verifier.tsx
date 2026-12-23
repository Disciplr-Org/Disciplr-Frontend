import type { RefObject } from "react";
import { VerifierSection } from "../CreateVaultSections";

export type VerifierProps = {
  verifierAddress: string;
  verifierAddressRef: RefObject<HTMLInputElement>;
  error?: string;
  onChange: (value: string) => void;
};

export function Verifier(props: VerifierProps) {
  return <VerifierSection {...props} />;
}

export default Verifier;
