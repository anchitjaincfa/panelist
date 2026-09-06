import { ClientOnly } from "../../ClientOnly";
import { QueueScreen } from "../QueueScreen";

export default function Page() {
  return (
    <ClientOnly>
      <QueueScreen />
    </ClientOnly>
  );
}
