import { ClientOnly } from "../ClientOnly";
import { IndependenceScreen } from "./IndependenceScreen";

export default function Page() {
  return (
    <ClientOnly>
      <IndependenceScreen />
    </ClientOnly>
  );
}
