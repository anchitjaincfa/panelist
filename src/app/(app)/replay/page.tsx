import { ClientOnly } from "../ClientOnly";
import { ReplayScreen } from "./ReplayScreen";

export default function Page() {
  return (
    <ClientOnly>
      <ReplayScreen />
    </ClientOnly>
  );
}
