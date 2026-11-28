import { Suspense } from "react";

import { Button } from "@/components/ui/button";
import { signOut } from "@/features/auth/actions";
import { AiLauncher } from "@/features/ai/AiLauncher";
import { TechNavPills } from "@/features/jobs/TechTabs";
import { SoundToggle } from "@/features/notifications/SoundToggle";
import { BottomTabs } from "@/features/shell/BottomTabs";
import { PhoneMenu } from "@/features/shell/PhoneMenu";
import { requireUser } from "@/lib/auth";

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
 * Account controls, as on the staff top bar: in the bar on desktop, in the Menu sheet on
 * phones. Reads the session, so it renders inside Suspense.
 */
async function TechAccount() {
  const user = await requireUser(["technician"]);
  return (
    <>
      <div className="hidden items-center gap-3 lg:ml-auto lg:flex">
        <SoundToggle initialEnabled={user.soundEnabled} />
        <SignOutButton />
      </div>
      <div className="ml-auto lg:hidden">
        <PhoneMenu>
          <SoundToggle initialEnabled={user.soundEnabled} className="h-11 px-4" />
          <SignOutButton />
          <span className="basis-full text-sm text-muted-foreground">
            {user.fullName} · Technician
          </span>
        </PhoneMenu>
      </div>
    </>
  );
}

function TechHeader() {
  return (
    <header className="flex min-h-16 items-center gap-x-6 gap-y-2 border-b bg-card px-4 py-3 lg:px-6">
      <span className="flex items-center gap-2 font-bold">
        <span aria-hidden="true" className="inline-block size-6 rounded-lg bg-primary" />
        Sejuk Sejuk
      </span>
      {/* usePathname reads the URL, which Cache Components requires inside Suspense. */}
      <Suspense fallback={null}>
        <TechNavPills />
      </Suspense>
      <Suspense fallback={null}>
        <TechAccount />
      </Suspense>
    </header>
  );
}

export default function TechLayout({ children }: LayoutProps<"/">) {
  return (
    // The same phone shell as the office's: top bar and bottom tabs stay put and only the
    // content between them scrolls, so the tabs never sit over a job (below 1024px).
    // Desktop: top nav and a wide page that scrolls as a whole.
    <div className="flex h-dvh flex-col bg-background lg:h-auto lg:min-h-dvh">
      <TechHeader />
      {/* On desktop the right gutter and bottom padding keep content clear of the AI button;
          on phones the job lists leave room to scroll clear of it. */}
      <main className="mx-auto flex min-h-0 w-full max-w-7xl flex-1 flex-col gap-4 overflow-y-auto px-4 pt-6 pb-24 lg:overflow-visible lg:pr-24 lg:pl-6">
        <Suspense fallback={<p className="text-muted-foreground">Loading…</p>}>{children}</Suspense>
      </main>
      {/* usePathname reads the URL, which Cache Components requires inside Suspense. */}
      <Suspense fallback={<div className="h-16 border-t bg-card lg:hidden" />}>
        <BottomTabs set="tech" />
      </Suspense>
      <Suspense fallback={null}>
        <AiLauncher isAboveTabs />
      </Suspense>
    </div>
  );
}
