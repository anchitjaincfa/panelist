import { ClientOnly } from "../ClientOnly";
import { DemoIndex } from "./_components/DemoIndex";

export default function Page() {
  return (
    <ClientOnly>
      <DemoIndex />
    </ClientOnly>
  );
}
