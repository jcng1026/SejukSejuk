import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";

import { SwaggerDocs } from "@/features/api/SwaggerDocs";
import { requireUser } from "@/lib/auth";
import { ROLES } from "@/lib/roles";
import { homeFor } from "@/lib/routes";

export const metadata: Metadata = { title: "API · Sejuk Sejuk Ops" };

async function Reference() {
  // Every role may read the reference; each endpoint still checks the caller's role.
  const user = await requireUser(ROLES);
  return (
    <>
      <p className="max-w-prose text-sm text-muted-foreground">
        Signed in as {user.fullName} ({user.role}). Try it out sends real requests as you: the
        database decides what your role may do, exactly as in the app.{" "}
        <Link href={homeFor(user.role)} className="font-semibold text-primary">
          Back to the app
        </Link>
      </p>
      <SwaggerDocs />
    </>
  );
}

export default function ApiDocsPage() {
  return (
    <main className="mx-auto flex w-full max-w-6xl flex-col gap-4 px-4 py-6">
      <h1 className="text-3xl">API reference</h1>
      <Suspense fallback={<p className="text-muted-foreground">Loading…</p>}>
        <Reference />
      </Suspense>
    </main>
  );
}
