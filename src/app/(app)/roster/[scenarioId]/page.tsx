import { ClientOnly } from "../../ClientOnly";
import { RosterScreen } from "../RosterScreen";
import { rosterScenarioIdList } from "@/view/roster";

/** Next 16: `params` is a Promise. */
export default async function Page({ params }: { params: Promise<{ scenarioId: string }> }) {
  const { scenarioId } = await params;
  return (
    <ClientOnly>
      <RosterScreen scenarioId={scenarioId} />
    </ClientOnly>
  );
}

export function generateStaticParams(): { scenarioId: string }[] {
  return rosterScenarioIdList().map((scenarioId) => ({ scenarioId }));
}
