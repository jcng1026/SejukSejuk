import Link from "next/link";

import { Button } from "@/components/ui/button";
import { signOut } from "@/features/auth/actions";
import { NotificationBell } from "@/features/notifications/NotificationBell";
import { SoundToggle } from "@/features/notifications/SoundToggle";
import { requireUser } from "@/lib/auth";

import { NavPills } from "./NavPills";
import { PhoneMenu } from "./PhoneMenu";

const STAFF = ["admin", "manager"] as const;

function Brand() {
  return (
    <Link href="/home" className="flex items-center gap-2 font-bold">
      <span aria-hidden="true" className="inline-block size-6 rounded-lg bg-primary" />
      Sejuk Sejuk
    </Link>
  );
}

/** Rendered while the session is read; same height so nothing jumps. */
export function StaffTopBarFallback() {
  return (
    <header className="flex min-h-16 items-center gap-x-6 gap-y-2 border-b bg-card px-4 py-3 lg:px-6">
      <Brand />
    </header>
  );
}

function SignOutButton() {
  return (
    <form action={signOut}>
      <Button type="submit" variant="ghost" size="sm" className="rounded-full">
        Sign out
      </Button>
    </form>
  );
}

/**
 * Phone layout below 1024px: brand, bell and a Menu sheet. Desktop layout above it:
 * nav pills, search and account controls in one bar.
 */
export async function StaffTopBar() {
  const user = await requireUser(STAFF);
  const isManager = user.role === "manager";
  const newOrder = user.role === "admin" && (
    <Button asChild className="rounded-full">
      <Link href="/orders/new">+ New order</Link>
    </Button>
  );
  const who = (
    <span className="text-sm text-muted-foreground">
      {user.fullName} · <span className="capitalize">{user.role}</span>
    </span>
  );
  return (
    <header className="flex min-h-16 items-center gap-x-6 gap-y-2 border-b bg-card px-4 py-3 lg:flex-wrap lg:px-6">
      <Brand />
      <NavPills isManager={isManager} />
      <form action="/orders" method="get" role="search" className="ml-auto hidden lg:block">
        <label htmlFor="topbar-search" className="sr-only">
          Search orders
        </label>
        <input
          id="topbar-search"
          name="q"
          type="search"
          placeholder="Search order, name, phone"
          className="h-9 w-56 rounded-full border border-input bg-background px-4 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
        />
      </form>
      <div className="ml-auto flex items-center gap-3 lg:ml-0">
        <div className="hidden items-center gap-3 lg:flex">
          {newOrder}
          <SoundToggle initialEnabled={user.soundEnabled} />
          <span className="hidden xl:inline">{who}</span>
          <SignOutButton />
        </div>
        <NotificationBell userId={user.id} />
        <PhoneMenu staffRole={user.role === "manager" ? "manager" : "admin"}>
          {newOrder}
          <SoundToggle initialEnabled={user.soundEnabled} className="h-11 px-4" />
          <SignOutButton />
          <span className="basis-full">{who}</span>
        </PhoneMenu>
      </div>
    </header>
  );
}
