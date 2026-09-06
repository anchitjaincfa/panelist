import { ClientOnly } from "../ClientOnly";
import { RosterScreen } from "./RosterScreen";

export default function Page() {
  return (
    <ClientOnly>
      <RosterScreen />
    </ClientOnly>
  );
}
