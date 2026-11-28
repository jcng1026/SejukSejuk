"use client";

import Link from "next/link";
import { useState, useTransition } from "react";

import { Button } from "@/components/ui/button";
import type { ActionError } from "@/lib/result";

import { setTechnicianActiveAction } from "./actions";

/**
 * Deactivate / Reactivate for one technician row. Rendered inside the row's flex-wrap
 * container: a refusal shows on its own full-width line under the row, with a way out.
 */
export function TechnicianActiveButton({
  profileId,
  name,
  isActive,
}: {
  profileId: string;
  name: string;
  isActive: boolean;
}) {
  const [isPending, startTransition] = useTransition();
  const [error, setError] = useState<ActionError | null>(null);

  function toggle() {
    setError(null);
    startTransition(async () => {
      const result = await setTechnicianActiveAction(profileId, !isActive);
      if (!result.ok) setError(result.error);
    });
  }

  return (
    <>
      <Button
        type="button"
        variant={isActive ? "outline" : "default"}
        disabled={isPending}
        onClick={toggle}
        aria-label={`${isActive ? "Deactivate" : "Reactivate"} ${name}`}
        className="rounded-full"
      >
        {isActive ? "Deactivate" : "Reactivate"}
      </Button>
      {error && (
        <p
          role="alert"
          className="flex basis-full flex-wrap items-center gap-x-3 gap-y-1 rounded-xl bg-flag-high-soft px-3 py-2 text-sm"
        >
          <span>{error.message}</span>
          {/* Open jobs block deactivation: go straight to them to reassign. */}
          {error.code === "CONFLICT" && (
            <Link
              href={`/orders?technician=${profileId}`}
              className="font-semibold text-primary underline-offset-4 hover:underline"
            >
              See {name}&apos;s jobs
            </Link>
          )}
        </p>
      )}
    </>
  );
}
