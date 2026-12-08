"use server";

import { redirect } from "next/navigation";

import { formValues, guardRecord, rpcFailure } from "@/lib/action-helpers";
import { fail, type FormState, type Result } from "@/lib/result";
import { createClient } from "@/lib/supabase/server";

import { completeJob, startJob } from "./commands";

// Form wrappers: the rules live in ./commands, shared with the REST API.

export async function startJobAction(orderId: string): Promise<Result<{ message: string }>> {
  return startJob(orderId);
}

/**
 * Records a file the browser has just uploaded to this job's Storage folder.
 * Type and size are read from Storage by the database, not taken from here.
 */
export async function registerAttachmentAction(
  orderId: string,
  path: string,
): Promise<Result<{ id: string }>> {
  const blocked = await guardRecord(orderId, "Job not found.");
  if (blocked) return blocked;
  if (typeof path !== "string" || !path.startsWith(`orders/${orderId}/`)) {
    return fail("VALIDATION", "Upload the file again.");
  }
  const supabase = await createClient();
  const { data, error } = await supabase
    .rpc("register_attachment", { p_order_id: orderId, p_storage_path: path })
    .single<{ id: string }>();
  if (error) return rpcFailure("register_attachment", error);
  return { ok: true, data };
}

export async function completeJobAction(
  orderId: string,
  _previous: FormState,
  formData: FormData,
): Promise<FormState> {
  const result = await completeJob(orderId, formValues(formData));
  if (!result.ok) return result;
  redirect(`/tech/jobs/${orderId}?done=1`);
}
