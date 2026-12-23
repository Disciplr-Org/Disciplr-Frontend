import type { RefObject } from "react";
import { DestinationsSection } from "../CreateVaultSections";
import type { CreateVaultErrors } from "../../utils/vaultValidation";

export type DestinationsProps = {
  successAddress: string;
  failureAddress: string;
  successAddressRef: RefObject<HTMLInputElement>;
  failureAddressRef: RefObject<HTMLInputElement>;
  errors: CreateVaultErrors;
  onSuccessAddressChange: (value: string) => void;
  onFailureAddressChange: (value: string) => void;
};

export function Destinations(props: DestinationsProps) {
  return <DestinationsSection {...props} />;
}

export default Destinations;
