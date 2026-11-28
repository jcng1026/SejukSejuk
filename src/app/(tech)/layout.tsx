import { Suspense } from "react";

import { Button } from "@/components/ui/button";
import { signOut } from "@/features/auth/actions";
import { AiLauncher } from "@/features/ai/AiLauncher";
import { TechNavPills, TechTabs } from "@/features/jobs/TechTabs";
import { SoundToggle } from "@/features/notifications/SoundToggle";
import { requireUser } from "@/lib/auth";

/** Reads the session, so it renders inside Suspense. */
async function TechSoundToggle() {
  const user = await requireUser(["technician"]);
  return <SoundToggle initialEnabled={user.soundEnabled} className="h-11 px-4" />;
}

function TechHeader() {
  return (
    <header className="flex items-center justify-between gap-6 border-b bg-card px-4 py-3 lg:min-h-16 lg:justify-start lg:px-6">
      <span className="flex items-center gap-2 font-bold">
        <span aria-hidden="true" className="inline-block size-6 rounded-lg bg-primary" />
        Sejuk Sejuk
      </span>
      {/* usePathname reads the URL, which Cache Components requires inside Suspense. */}
      <Suspense fallback={null}>
        <TechNavPills />
      </Suspense>
      <div className="flex items-center gap-1 lg:ml-auto">
        <Suspense fallback={null}>
          <TechSoundToggle />
        </Suspense>
        <form action={signOut}>
          <Button type="submit" variant="ghost" size="sm" className="h-11 rounded-full px-4">
            Sign out
          </Button>
        </form>
      </div>
    </header>
  );
}

export default function TechLayout({ children }: LayoutProps<"/">) {
  return (
    // Phone layout below 1024px: an app shell, where the header and tabs stay put and only the
    // content between them scrolls, so the tabs never sit over a job. Desktop (from 1024px):
    // top nav and a wide page that scrolls as a whole.
    <div className="mx-auto flex h-dvh w-full max-w-md flex-col bg-background lg:h-auto lg:min-h-dvh lg:max-w-none">
      <TechHeader />
      {/* On desktop the right gutter and bottom padding keep content clear of the AI button; on phones the job lists leave room to scroll clear of it. */}
      <main className="mx-auto flex min-h-0 w-full max-w-7xl flex-1 flex-col gap-4 overflow-y-auto px-4 py-4 lg:overflow-visible lg:pt-6 lg:pr-24 lg:pb-24 lg:pl-6">
        <Suspense fallback={<p className="text-muted-foreground">Loading…</p>}>{children}</Suspense>
      </main>
      {/* usePathname reads the URL, which Cache Components requires inside Suspense. */}
      <Suspense fallback={<div className="h-16 border-t bg-card lg:hidden" />}>
        <TechTabs />
      </Suspense>
      <Suspense fallback={null}>
        <AiLauncher isAboveTabs />
      </Suspense>
    </div>
  );
}
