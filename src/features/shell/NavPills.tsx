"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const LINKS = [
  { href: "/home", label: "Home" },
  { href: "/orders", label: "Orders" },
  { href: "/review", label: "Review" },
  { href: "/flags", label: "Flags" },
  { href: "/calendar", label: "Calendar" },
  { href: "/dashboard", label: "Dashboard" },
  { href: "/team", label: "Team" },
  { href: "/audit", label: "Audit" },
] as const;
/** FR-AI-8: only managers read the blocked AI request log. */
const MANAGER_LINKS = [{ href: "/ai-log", label: "AI log" }] as const;

export function staffLinks(isManager: boolean): readonly { href: string; label: string }[] {
  return isManager ? [...LINKS, ...MANAGER_LINKS] : LINKS;
}

export function isLinkActive(href: string, pathname: string): boolean {
  return pathname === href || pathname.startsWith(`${href}/`);
}

/** Desktop navigation; phones get the same links in the Menu (PhoneMenu) and the main ones as bottom tabs. */
export function NavPills({ isManager = false }: { isManager?: boolean }) {
  const pathname = usePathname();
  return (
    <nav
      aria-label="Main"
      className="hidden flex-wrap gap-1 rounded-full bg-background p-1 lg:flex"
    >
      {staffLinks(isManager).map((link) => {
        const isActive = isLinkActive(link.href, pathname);
        return (
          <Link
            key={link.href}
            href={link.href}
            aria-current={isActive ? "page" : undefined}
            className={
              isActive
                ? "rounded-full bg-ink px-4 py-2 text-sm font-semibold text-white"
                : "rounded-full px-4 py-2 text-sm font-semibold text-muted-foreground hover:bg-sand hover:text-foreground"
            }
          >
            {link.label}
          </Link>
        );
      })}
    </nav>
  );
}
