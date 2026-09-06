import { ClientOnly } from "../ClientOnly";
import { PipelineScreen } from "./PipelineScreen";

export default function Page() {
  return (
    <ClientOnly>
      <PipelineScreen />
    </ClientOnly>
  );
}
