"use server";

import { formValues } from "@/lib/action-helpers";
import type { FormState } from "@/lib/result";

import { raiseFlag, resolveFlag } from "./commands";

// Form wrappers: the rules live in ./commands, shared with the REST API.

export async function raiseFlagAction(
  orderId: string,
  _previous: FormState,
  formData: FormData,
): Promise<FormState> {
  const result = await raiseFlag(orderId, formValues(formData));
  return result.ok ? { ok: true, data: { message: result.data.message } } : result;
}

export async function resolveFlagAction(
  flagId: string,
  _previous: FormState,
  formData: FormData,
): Promise<FormState> {
  return resolveFlag(flagId, formValues(formData));
}
