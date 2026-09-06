import { ClientOnly } from "../ClientOnly";
import { ProviderScreen } from "./ProviderScreen";

export default function Page() {
  return (
    <ClientOnly>
      <ProviderScreen />
    </ClientOnly>
  );
}
