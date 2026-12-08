import { z } from "zod";

import { reasonSchema } from "@/features/orders/schema";

// Review form fields, shared by the Server Actions, the REST API and its OpenAPI document.

export const sendBackSchema = z.object({ reason: reasonSchema });

export const closeSchema = z.object({
  note: z.string().trim().max(500, { error: "Keep the note under 500 characters." }).optional(),
});
