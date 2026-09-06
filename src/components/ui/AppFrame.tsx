"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState, type ReactNode } from "react";
import { NAV, navByGroup, navEntryFor } from "@/app/nav.config";
import { cn } from "./tokens";

/**
 * The persistent chrome: a left navigation rail and a top bar.
 *
 * The top bar carries a slot for the clock control. Foundation leaves it empty
 * on purpose - the clock owns world state and belongs to the agent that owns
 * the world, not to the shell.
 */
export interface AppFrameProps {
  readonly children: ReactNode;
  /** TODO(f2): the AdvanceClock control mounts here. */
  readonly clockSlot?: ReactNode | undefined;
  readonly banner?: ReactNode | undefined;
}

export function AppFrame({ children, clockSlot, banner }: AppFrameProps) {
  const pathname = usePathname();
  const [navOpen, setNavOpen] = useState(false);
  const active = navEntryFor(pathname);
  const groups = navByGroup();

  return (
    <div className="min-h-dvh bg-canvas">
      <div className="mx-auto flex w-full max-w-[110rem]">
        {/* ---- left rail ---------------------------------------------- */}
        <aside
          className={cn(
            "fixed inset-y-0 left-0 z-40 w-64 shrink-0 border-r border-border bg-surface transition-transform lg:sticky lg:top-0 lg:h-dvh lg:translate-x-0",
            navOpen ? "translate-x-0 shadow-overlay" : "-translate-x-full"
          )}
        >
          <div className="flex h-full flex-col">
            <div className="flex h-14 items-center gap-2 border-b border-border px-4">
              <Link href="/" className="flex min-w-0 items-baseline gap-2">
                <span className="text-sm font-semibold tracking-[-0.014em] text-fg">Panelist</span>
                <span className="truncate text-2xs text-fg-faint">own your panel</span>
              </Link>
            </div>

            <nav className="min-h-0 flex-1 overflow-y-auto scrollbar-thin px-2 py-3">
              {groups.map((group) => (
                <div key={group.group} className="mb-4 last:mb-0">
                  <div className="px-2 pb-1 text-2xs font-medium uppercase text-fg-faint">
                    {group.group}
                  </div>
                  <ul className="space-y-px">
                    {group.entries.map((entry) => {
                      const isActive = active?.href === entry.href;
                      return (
                        <li key={entry.href}>
                          <Link
                            href={entry.href}
                            title={entry.description}
                            onClick={() => setNavOpen(false)}
                            aria-current={isActive ? "page" : undefined}
                            className={cn(
                              "block truncate rounded-md px-2 py-1.5 text-[0.8125rem] transition-colors",
                              isActive
                                ? "bg-accent-soft font-medium text-accent"
                                : "text-fg-muted hover:bg-surface-2 hover:text-fg"
                            )}
                          >
                            {entry.label}
                          </Link>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              ))}
            </nav>

            <div className="border-t border-border px-4 py-3 text-2xs leading-relaxed text-fg-faint">
              Synthetic sandbox. All payers, plans, people and claims are invented; no real
              patient data is present.
            </div>
          </div>
        </aside>

        {navOpen ? (
          <button
            type="button"
            aria-label="Close navigation"
            onClick={() => setNavOpen(false)}
            className="fixed inset-0 z-30 bg-canvas/70 lg:hidden"
          />
        ) : null}

        {/* ---- main column -------------------------------------------- */}
        <div className="flex min-w-0 flex-1 flex-col">
          <header className="sticky top-0 z-20 flex h-14 items-center gap-3 border-b border-border bg-surface/85 px-4 backdrop-blur-md sm:px-6">
            <button
              type="button"
              onClick={() => setNavOpen((v) => !v)}
              aria-label="Toggle navigation"
              className="-ml-1 rounded-md px-2 py-1 text-xs font-medium text-fg-muted transition-colors hover:bg-surface-2 hover:text-fg lg:hidden"
            >
              Menu
            </button>

            <div className="min-w-0 flex-1">
              <div className="truncate text-[0.8125rem] font-medium text-fg">
                {active?.label ?? "Panelist"}
              </div>
            </div>

            {/* Clock control mounts here. */}
            <div className="flex shrink-0 items-center gap-2" data-slot="clock">
              {clockSlot}
            </div>
          </header>

          {banner}

          <main className="min-w-0 flex-1 px-4 py-6 sm:px-6 sm:py-8">
            <div className="mx-auto w-full max-w-[80rem] space-y-6">{children}</div>
          </main>

          <footer className="border-t border-border px-4 py-4 text-2xs leading-relaxed text-fg-faint sm:px-6">
            Panelist is not affiliated with, endorsed by, or sponsored by any platform named.
            All marks belong to their owners. Decision support only - not billing, legal or
            tax advice.
          </footer>
        </div>
      </div>
    </div>
  );
}

export const NAV_ENTRY_COUNT = NAV.length;
