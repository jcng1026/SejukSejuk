"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { Dialog as DialogPrimitive } from "radix-ui";

import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle, DialogTrigger } from "@/components/ui/dialog";

import { isLinkActive, staffLinks } from "./NavPills";

/** Tailwind's `lg` breakpoint, where the desktop layout takes over. */
const DESKTOP_QUERY = "(min-width: 1024px)";

/**
 * The phone layout's Menu, the same for every role: a button in the top bar opens a sheet
 * with the role's pages (if any beyond its bottom tabs), search (staff) and the account
 * controls, passed in as children.
 */
export function PhoneMenu({
  staffRole,
  children,
}: {
  /** Admin and manager get every office page and search; technicians use their tabs. */
  staffRole?: "admin" | "manager";
  children: ReactNode;
}) {
  const links = staffRole ? staffLinks(staffRole === "manager") : [];
  const hasSearch = staffRole !== undefined;
  const pathname = usePathname();
  const [isOpen, setIsOpen] = useState(false);

  // The sheet only belongs to the phone layout: close it if the screen grows into the
  // desktop one (a tablet rotated, a window resized), or it would cover the desktop bar.
  useEffect(() => {
    const desktop = window.matchMedia(DESKTOP_QUERY);
    const close = () => {
      if (desktop.matches) setIsOpen(false);
    };
    desktop.addEventListener("change", close);
    return () => desktop.removeEventListener("change", close);
  }, []);

  return (
    <Dialog open={isOpen} onOpenChange={setIsOpen}>
      <DialogTrigger asChild>
        <Button variant="outline" className="h-11 rounded-full px-4 lg:hidden">
          Menu
        </Button>
      </DialogTrigger>
      <DialogContent
        // The title says it all; no description to point at.
        aria-describedby={undefined}
        // Focus the sheet, not the search box: on a phone that would pop up the keyboard.
        onOpenAutoFocus={(event) => {
          event.preventDefault();
          (event.currentTarget as HTMLElement).focus();
        }}
        className="top-0 left-0 max-h-dvh w-full max-w-full translate-x-0 translate-y-0 gap-4 rounded-none rounded-b-2xl p-4 pt-[max(env(safe-area-inset-top),1rem)] sm:max-w-full"
      >
        <DialogTitle className="text-base font-semibold">Menu</DialogTitle>
        {hasSearch && (
          <form action="/orders" method="get" role="search" onSubmit={() => setIsOpen(false)}>
            <label htmlFor="menu-search" className="sr-only">
              Search orders
            </label>
            <input
              id="menu-search"
              name="q"
              type="search"
              placeholder="Search order, name, phone"
              className="h-11 w-full rounded-full border border-input bg-background px-4 text-base outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
            />
          </form>
        )}
        {links.length > 0 && (
          <nav aria-label="Main" className="grid grid-cols-2 gap-2">
            {links.map((link) => {
              const isActive = isLinkActive(link.href, pathname);
              return (
                <DialogPrimitive.Close key={link.href} asChild>
                  <Link
                    href={link.href}
                    aria-current={isActive ? "page" : undefined}
                    className={`flex min-h-11 items-center rounded-full px-4 text-sm font-semibold ${
                      isActive ? "bg-ink text-white" : "bg-background text-foreground"
                    }`}
                  >
                    {link.label}
                  </Link>
                </DialogPrimitive.Close>
              );
            })}
          </nav>
        )}
        <div
          className={`flex flex-wrap items-center gap-2 ${links.length > 0 ? "border-t pt-4" : ""}`}
        >
          {children}
        </div>
      </DialogContent>
    </Dialog>
  );
}
