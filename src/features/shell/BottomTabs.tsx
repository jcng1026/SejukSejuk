"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

export interface Tab {
  href: string;
  label: string;
  /** SVG path (24 × 24, stroked). */
  icon: string;
  /** Active only on this exact path (e.g. /tech), not on pages below it. */
  isExact?: boolean;
}

/** The technician's main pages: the phone tab bar and the desktop pills. */
export const TECH_TABS: readonly Tab[] = [
  { href: "/tech", label: "Today", icon: "M3 12h18M12 3v18", isExact: true },
  { href: "/tech/upcoming", label: "Upcoming", icon: "M4 7h16M4 12h16M4 17h10" },
  {
    href: "/tech/history",
    label: "History",
    icon: "M12 8v4l3 2M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0",
  },
];

/** The office's most used pages; every page is also in the Menu. */
export const STAFF_TABS: readonly Tab[] = [
  { href: "/home", label: "Home", icon: "M3 11l9-8 9 8M5 9.5V21h5v-6h4v6h5V9.5" },
  { href: "/orders", label: "Orders", icon: "M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01" },
  { href: "/review", label: "Review", icon: "M5 13l4 4L19 7" },
  { href: "/calendar", label: "Calendar", icon: "M4 6h16v14H4zM4 10h16M8 3v4M16 3v4" },
];

/** Server layouts pass a key, not the tab list: a client module's constants do not cross to the server. */
const TAB_SETS = {
  staff: { label: "Main", tabs: STAFF_TABS },
  tech: { label: "Jobs", tabs: TECH_TABS },
} as const;

/** Grid columns per tab count (Tailwind needs whole class names). */
const COLUMNS: Record<number, string> = { 3: "grid-cols-3", 4: "grid-cols-4" };

export function isTabActive(tab: Tab, pathname: string): boolean {
  return tab.isExact
    ? pathname === tab.href
    : pathname === tab.href || pathname.startsWith(`${tab.href}/`);
}

/**
 * The phone layout's bottom tab bar, the same for every role. It sits below the scrolling
 * content (never over it); desktops use the top bar instead.
 */
export function BottomTabs({ set }: { set: keyof typeof TAB_SETS }) {
  const pathname = usePathname();
  const { label, tabs } = TAB_SETS[set];
  return (
    <nav
      aria-label={label}
      className={`grid ${COLUMNS[tabs.length] ?? "grid-cols-4"} border-t bg-card pt-2 pb-[max(env(safe-area-inset-bottom),0.75rem)] lg:hidden`}
    >
      {tabs.map((tab) => {
        const isActive = isTabActive(tab, pathname);
        return (
          <Link
            key={tab.href}
            href={tab.href}
            aria-current={isActive ? "page" : undefined}
            className={`flex min-h-11 flex-col items-center justify-center gap-1 text-xs font-semibold ${
              isActive ? "text-primary" : "text-muted-foreground"
            }`}
          >
            <svg
              aria-hidden="true"
              viewBox="0 0 24 24"
              className="size-5"
              fill="none"
              stroke="currentColor"
              strokeWidth={2}
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d={tab.icon} />
            </svg>
            {tab.label}
          </Link>
        );
      })}
    </nav>
  );
}
