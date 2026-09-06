import { ClientOnly } from "../ClientOnly";
import { EvalScreen } from "./EvalScreen";

export default function Page() {
  return (
    <ClientOnly>
      <EvalScreen />
    </ClientOnly>
  );
}
