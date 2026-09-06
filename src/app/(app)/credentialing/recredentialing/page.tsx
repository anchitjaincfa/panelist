import { ClientOnly } from "../../ClientOnly";
import { RecredentialScreen } from "../RecredentialScreen";

export default function Page() {
  return (
    <ClientOnly>
      <RecredentialScreen />
    </ClientOnly>
  );
}
