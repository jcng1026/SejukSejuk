"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

import { isTabActive, TECH_TABS } from "@/features/shell/BottomTabs";

/** The technician's tabs as top-bar pills, for the desktop layout (phones use BottomTabs). */
export function TechNavPills() {
  const pathname = usePathname();
  return (
    <nav aria-label="Jobs" className="hidden gap-1 rounded-full bg-background p-1 lg:flex">
      {TECH_TABS.map((tab) => {
        const isActive = isTabActive(tab, pathname);
        return (
          <Link
            key={tab.href}
            href={tab.href}
            aria-current={isActive ? "page" : undefined}
            className={
              isActive
                ? "rounded-full bg-ink px-4 py-2 text-sm font-semibold text-white"
                : "rounded-full px-4 py-2 text-sm font-semibold text-muted-foreground hover:bg-sand hover:text-foreground"
            }
          >
            {tab.label}
          </Link>
        );
      })}
    </nav>
  );
}
