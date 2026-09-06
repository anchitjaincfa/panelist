/**
 * One of the four compiled-in demo scenarios.
 *
 * Next 16: `params` is a PROMISE. `generateStaticParams` enumerates all four so every demo URL
 * is prerendered — an unprerendered demo route is a route that can cold-start, which is exactly
 * what these four exist to prevent.
 */
import { ClientOnly } from "../../ClientOnly";
import { DemoScreen } from "../_components/DemoScreen";
import { scenarioIds } from "@/view/public";

export function generateStaticParams(): { scenario: string }[] {
  return scenarioIds().map((scenario) => ({ scenario }));
}

export default async function Page({
  params,
}: {
  params: Promise<{ scenario: string }>;
}) {
  const { scenario } = await params;
  return (
    <ClientOnly>
      <DemoScreen scenarioId={scenario} />
    </ClientOnly>
  );
}
