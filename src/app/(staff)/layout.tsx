import { Suspense } from "react";

import { AiLauncher } from "@/features/ai/AiLauncher";
import { StaffTopBar, StaffTopBarFallback } from "@/features/shell/StaffTopBar";

export default function StaffLayout({ children }: LayoutProps<"/">) {
  return (
    <div className="flex min-h-dvh flex-col">
      <Suspense fallback={<StaffTopBarFallback />}>
        <StaffTopBar />
      </Suspense>
      {/* The round AI button (bottom right) never covers content: bottom padding lets the
          last item scroll clear of it, and on desktop a right gutter keeps every item clear. */}
      <main className="mx-auto w-full max-w-7xl flex-1 px-4 pt-6 pb-24 lg:pr-24 lg:pl-6">
        {children}
      </main>
      <Suspense fallback={null}>
        <AiLauncher />
      </Suspense>
    </div>
  );
}
