import { ClientOnly } from "../../ClientOnly";
import { ReadinessScreen } from "../ReadinessScreen";

export default function Page() {
  return (
    <ClientOnly>
      <ReadinessScreen />
    </ClientOnly>
  );
}
