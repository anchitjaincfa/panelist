import { ClientOnly } from "../../ClientOnly";
import { StallScreen } from "../StallScreen";

export default function Page() {
  return (
    <ClientOnly>
      <StallScreen />
    </ClientOnly>
  );
}
