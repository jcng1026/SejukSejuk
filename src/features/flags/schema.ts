import { z } from "zod";

// Flag form fields, shared by the Server Actions, the REST API and its OpenAPI document.

export const raiseSchema = z.object({
  severity: z.enum(["high", "medium", "low"], { error: "Choose a level." }),
  message: z.string().trim().min(1, { error: "Describe the issue." }).max(300),
});

export const resolveSchema = z.object({
  note: z.string().trim().min(1, { error: "Say how it was resolved." }).max(1000),
});
