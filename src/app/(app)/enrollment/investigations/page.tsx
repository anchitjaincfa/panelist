import { ClientOnly } from "../../ClientOnly";
import { InvestigationsScreen } from "../InvestigationsScreen";

export default function Page() {
  return (
    <ClientOnly>
      <InvestigationsScreen />
    </ClientOnly>
  );
}
