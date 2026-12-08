"use server";

import { formValues } from "@/lib/action-helpers";
import type { FormState, Result } from "@/lib/result";

import { approveOrder, closeOrder, sendBackOrder } from "./commands";

// Form wrappers: the rules live in ./commands, shared with the REST API.

export async function approveOrderAction(orderId: string): Promise<Result<{ message: string }>> {
  return approveOrder(orderId);
}

export async function sendBackOrderAction(
  orderId: string,
  _previous: FormState,
  formData: FormData,
): Promise<FormState> {
  return sendBackOrder(orderId, formValues(formData));
}

export async function closeOrderAction(
  orderId: string,
  _previous: FormState,
  formData: FormData,
): Promise<FormState> {
  return closeOrder(orderId, formValues(formData));
}
