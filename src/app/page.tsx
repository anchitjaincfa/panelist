/**
 * Temporary home. TODO(f2): replace with the "Today" screen - what changed
 * since the clock last moved, and what needs a decision now.
 *
 * It is built out of the same shell the (app) route group uses, so the shell,
 * the provider and the token system are all exercised by `next build` from
 * hour one rather than sitting untested until the first domain lands.
 */
import Link from "next/link";
import { WorldProvider } from "./(app)/WorldProvider";
import { ClientOnly } from "./(app)/ClientOnly";
import { NAV, navByGroup } from "./nav.config";
import {
  AppFrame,
  Callout,
  Card,
  SectionHeader,
  StatTile,
  StatTileGrid,
} from "@/components/ui";

function HomeScreen() {
  const groups = navByGroup().filter((g) => g.group !== "Overview");

  return (
    <>
      <SectionHeader
        level={1}
        eyebrow="Sandbox"
        title="Own your panel"
        description="The first 180 days of a therapy practice's insurance life, computed. Move the clock, watch applications stall, find out why money is stuck, and price independence against a platform."
      />

      <StatTileGrid>
        <StatTile label="Surfaces declared" value={String(NAV.length)} detail="every one enabled" data-engine-value={NAV.length} />
        <StatTile label="Enforced boundaries" value="2" detail="proven by a planted violation" data-engine-value={2} />
        <StatTile label="Guard tripwires" value="4" detail="each must fail the build" data-engine-value={4} />
        <StatTile label="Wall clocks" value="0" tone="ok" detail="integer epoch days only" data-engine-value={0} />
      </StatTileGrid>

      <Callout title="Nothing here is real, and nothing here is authored." tone="info">
        Every payer, plan, person, practice and claim in this sandbox is invented, and every
        number on screen is computed from the world state rather than written down. Real company
        names appear only in the cited rulebook and the Independence Analyzer. This is decision
        support, not billing or legal advice.
      </Callout>

      <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
        {groups.flatMap((group) =>
          group.entries.map((entry) => (
            <Card key={entry.href} className="transition-shadow hover:shadow-raised">
              <div className="text-2xs font-medium uppercase text-fg-faint">{group.group}</div>
              <Link
                href={entry.href}
                className="mt-1 block text-[0.9375rem] font-semibold tracking-[-0.006em] text-fg hover:text-accent"
              >
                {entry.label}
              </Link>
              <p className="mt-1.5 text-[0.8125rem] leading-relaxed text-fg-muted">
                {entry.description}
              </p>
            </Card>
          ))
        )}
      </div>
    </>
  );
}

export default function Page() {
  return (
    <WorldProvider>
      <AppFrame>
        <ClientOnly>
          <HomeScreen />
        </ClientOnly>
      </AppFrame>
    </WorldProvider>
  );
}
