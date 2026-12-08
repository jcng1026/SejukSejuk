import "server-only";

import { revalidatePath } from "next/cache";

import type { FieldValues } from "@/features/orders/commands";
import { fieldErrors } from "@/features/orders/schema";
import { guardRecord, rpcFailure, validationFailure } from "@/lib/action-helpers";
import type { Result } from "@/lib/result";
import { createClient } from "@/lib/supabase/server";

import { completeJobSchema } from "./schema";

// Job commands shared by the form Server Actions and the REST API.

const guard = (orderId: unknown) => guardRecord(orderId, "Job not found.");

function refresh(orderId: string): void {
  revalidatePath("/tech");
  revalidatePath(`/tech/jobs/${orderId}`);
  revalidatePath(`/orders/${orderId}`);
}

export async function startJob(orderId: string): Promise<Result<{ message: string }>> {
  const blocked = await guard(orderId);
  if (blocked) return blocked;
  const supabase = await createClient();
  const { error } = await supabase.rpc("start_job", { p_order_id: orderId });
  if (error) return rpcFailure("start_job", error);
  refresh(orderId);
  return { ok: true, data: { message: "Job started." } };
}

export async function completeJob(
  orderId: string,
  values: FieldValues,
): Promise<Result<{ message: string }>> {
  const blocked = await guard(orderId);
  if (blocked) return blocked;
  const parsed = completeJobSchema(orderId).safeParse(values);
  if (!parsed.success) return validationFailure(fieldErrors(parsed.error));
  const input = parsed.data;
  const supabase = await createClient();
  // Technician name and completion time are stamped by the database, never sent from here.
  const { error } = await supabase.rpc("complete_job", {
    p_order_id: orderId,
    p_work_done: input.workDone,
    p_extra_sen: input.extraSen,
    p_remarks: input.remarks,
    p_payment_amount_sen: input.payment?.amountSen ?? null,
    p_payment_method: input.payment?.method ?? null,
    p_payment_receipt_path: input.payment?.receiptPath ?? null,
  });
  if (error) return rpcFailure("complete_job", error);
  refresh(orderId);
  return { ok: true, data: { message: "Job marked done." } };
}
