import { Suspense } from "react";

import { AiLauncher } from "@/features/ai/AiLauncher";
import { BottomTabs } from "@/features/shell/BottomTabs";
import { StaffTopBar, StaffTopBarFallback } from "@/features/shell/StaffTopBar";

export default function StaffLayout({ children }: LayoutProps<"/">) {
  return (
    // The same phone shell as the technician's: top bar and bottom tabs stay put and only the
    // content between them scrolls (below 1024px). Desktop: top bar, page scrolls as a whole.
    <div className="flex h-dvh flex-col lg:h-auto lg:min-h-dvh">
      <Suspense fallback={<StaffTopBarFallback />}>
        <StaffTopBar />
      </Suspense>
      {/* The round AI button (bottom right) never covers content: bottom padding lets the
          last item scroll clear of it, and on desktop a right gutter keeps every item clear. */}
      <main className="mx-auto min-h-0 w-full max-w-7xl flex-1 overflow-y-auto px-4 pt-6 pb-24 lg:overflow-visible lg:pr-24 lg:pl-6">
        {children}
      </main>
      {/* usePathname reads the URL, which Cache Components requires inside Suspense. */}
      <Suspense fallback={<div className="h-16 border-t bg-card lg:hidden" />}>
        <BottomTabs set="staff" />
      </Suspense>
      <Suspense fallback={null}>
        <AiLauncher isAboveTabs />
      </Suspense>
    </div>
  );
}
