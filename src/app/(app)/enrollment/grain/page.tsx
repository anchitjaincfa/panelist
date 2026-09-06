import { ClientOnly } from "../../ClientOnly";
import { GrainScreen } from "../GrainScreen";

export default function Page() {
  return (
    <ClientOnly>
      <GrainScreen />
    </ClientOnly>
  );
}
