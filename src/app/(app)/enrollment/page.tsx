import { ClientOnly } from "../ClientOnly";
import { TriageScreen } from "./TriageScreen";

export default function Page() {
  return (
    <ClientOnly>
      <TriageScreen />
    </ClientOnly>
  );
}
