// Response envelope for Server Actions and the AI route (docs/3-design/05-api-spec.md §1).

/** Every error code a caller can receive; also listed in the OpenAPI document. */
export const ERROR_CODES = [
  "VALIDATION",
  "UNAUTHENTICATED",
  "FORBIDDEN",
  "NOT_FOUND",
  "INVALID_TRANSITION",
  "CONFLICT",
  "RATE_LIMITED",
  "AI_BLOCKED",
  "AI_UNAVAILABLE",
  "INTERNAL",
] as const;

export type ErrorCode = (typeof ERROR_CODES)[number];

export interface ActionError {
  code: ErrorCode;
  message: string;
  field?: string;
  /** Per-field messages for forms (VALIDATION only). */
  fields?: Record<string, string>;
}

export type Failure = { ok: false; error: ActionError };
export type Result<T> = { ok: true; data: T } | Failure;

export function fail(code: ErrorCode, message: string, field?: string): Failure {
  return { ok: false, error: field ? { code, message, field } : { code, message } };
}

/** State returned to a form by its Server Action (null before the first submit). */
export type FormState = Failure | { ok: true; data: { message: string } } | null;
