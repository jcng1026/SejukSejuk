import { z } from "zod";

import { raiseSchema, resolveSchema } from "@/features/flags/schema";
import { completeJobSchema, PAYMENT_METHODS } from "@/features/jobs/schema";
import {
  assignSchema,
  editOrderSchema,
  newOrderSchema,
  rescheduleSchema,
} from "@/features/orders/schema";
import { closeSchema, sendBackSchema } from "@/features/review/schema";
import { ERROR_CODES } from "@/lib/result";

// The OpenAPI 3.1 document for the REST endpoints, served at /api/openapi and shown by
// Swagger UI at /api-docs. Request bodies come from the same Zod schemas the forms use, so
// the documentation cannot drift from the validation.

type Json = Record<string, unknown>;

/** A form schema's input as JSON Schema: the fields a caller sends, as text. */
function fields(schema: z.ZodType, extra: Record<string, Json> = {}): Json {
  const json = z.toJSONSchema(schema, { io: "input", unrepresentable: "any" }) as Json;
  delete json.$schema; // OpenAPI 3.1 already speaks this JSON Schema dialect
  return Object.keys(extra).length === 0
    ? json
    : { ...json, properties: { ...(json.properties as Json), ...extra } };
}

/** An admin edit's body: the form's fields plus the order's version, which is required (FMEA #8). */
function editBody(schema: z.ZodType): Json {
  const json = fields(schema, {
    expectedUpdatedAt: {
      type: "string",
      format: "date-time",
      description:
        "Required: the order's updatedAt as you loaded it (GET /api/orders/{id}). If the order changed since, the edit is refused with 409 CONFLICT.",
    },
  });
  return { ...json, required: [...((json.required as string[]) ?? []), "expectedUpdatedAt"] };
}

const orderId = {
  name: "id",
  in: "path",
  required: true,
  description: "The order's id (a UUID, not the ORD-… number).",
  schema: { type: "string", format: "uuid" },
};

const json = (schema: Json) => ({ content: { "application/json": { schema } } });
const ref = (name: string) => ({ $ref: `#/components/responses/${name}` });

/** A write operation: who may call it, its body, and the answers it can give. */
function write(options: {
  summary: string;
  description: string;
  tag: string;
  body?: Json;
  success?: number;
  data?: Json;
  errors: string[];
}): Json {
  return {
    tags: [options.tag],
    summary: options.summary,
    description: options.description,
    ...(options.body ? { requestBody: { required: true, ...json(options.body) } } : {}),
    responses: {
      [String(options.success ?? 200)]: {
        description: "Done.",
        ...json({
          type: "object",
          required: ["ok", "data"],
          properties: {
            ok: { const: true },
            data: options.data ?? { $ref: "#/components/schemas/Message" },
          },
        }),
      },
      ...Object.fromEntries(options.errors.map((name) => [statusOf[name], ref(name)])),
    },
  };
}

const statusOf: Record<string, string> = {
  BadRequest: "400",
  Unauthenticated: "401",
  Forbidden: "403",
  NotFound: "404",
  Conflict: "409",
};

const errorResponse = (description: string) => ({
  description,
  ...json({ $ref: "#/components/schemas/Error" }),
});

export function buildOpenApi(): Json {
  return {
    openapi: "3.1.0",
    info: {
      title: "Sejuk Sejuk Ops API",
      version: "1.0.0",
      description: [
        "The order workflow over HTTP: the same commands, checks and messages as the app's forms.",
        "",
        "**Signing in**: requests use the app's session cookie. Sign in at /login in this browser, then use Try it out here. Calls from other sites are refused.",
        "",
        "**Who may do what** is decided by the database for every call (row-level security and role-checked functions), whatever the caller sends.",
        "",
        "**Fields** are the form's fields: amounts in RM as text (`250` or `250.50`), Malaysian phone numbers in any common format, dates as `YYYY-MM-DD` and times as `HH:MM` in Malaysia time. Numbers may be sent as numbers, and a checkbox field such as `paymentReceived` as `true`.",
        "",
        "**Answers** are `{ ok: true, data }` or `{ ok: false, error: { code, message, fields? } }`.",
      ].join("\n"),
    },
    servers: [{ url: "/" }],
    security: [{ sessionCookie: [] }],
    tags: [
      {
        name: "Orders",
        description: "Create, read and change orders (admin; reads for every role).",
      },
      { name: "Jobs", description: "The technician's start and finish." },
      { name: "Review", description: "The manager's approve, send back and close." },
      { name: "Flags", description: "Manual flags and their resolution." },
    ],
    paths: {
      "/api/orders": {
        get: {
          tags: ["Orders"],
          summary: "List orders",
          description:
            "Newest scheduled first, 25 a page. Staff see every order; a technician sees their own.",
          parameters: [
            {
              name: "q",
              in: "query",
              schema: { type: "string" },
              description: "Order number, customer name or phone.",
            },
            {
              name: "status",
              in: "query",
              schema: {
                type: "string",
                enum: ["new", "assigned", "in_progress", "job_done", "reviewed", "closed"],
              },
            },
            { name: "technician", in: "query", schema: { type: "string", format: "uuid" } },
            { name: "from", in: "query", schema: { type: "string", format: "date" } },
            { name: "to", in: "query", schema: { type: "string", format: "date" } },
            {
              name: "flagged",
              in: "query",
              schema: { type: "string", enum: ["1"] },
              description: "Only orders with an open flag.",
            },
            { name: "page", in: "query", schema: { type: "integer", minimum: 1 } },
          ],
          responses: {
            "200": { description: "One page of orders." },
            "401": ref("Unauthenticated"),
          },
        },
        post: write({
          tag: "Orders",
          summary: "Create an order",
          description: "Admin only. With a technician the order starts Assigned, otherwise New.",
          body: fields(newOrderSchema),
          success: 201,
          data: {
            type: "object",
            properties: {
              id: { type: "string", format: "uuid" },
              orderNo: { type: "string", example: "ORD-261208-0001" },
              status: { type: "string" },
            },
          },
          errors: ["BadRequest", "Unauthenticated", "Forbidden"],
        }),
      },
      "/api/orders/{id}": {
        parameters: [orderId],
        get: {
          tags: ["Orders"],
          summary: "One order",
          description: "With its job record, payment, flags, messages and timeline.",
          responses: {
            "200": { description: "The order." },
            "401": ref("Unauthenticated"),
            "404": ref("NotFound"),
          },
        },
        patch: write({
          tag: "Orders",
          summary: "Edit customer and job details",
          description:
            "Admin only, before Job Done. A reason is required once the order is assigned.",
          body: editBody(editOrderSchema),
          errors: ["BadRequest", "Unauthenticated", "Forbidden", "NotFound", "Conflict"],
        }),
      },
      "/api/orders/{id}/assign": {
        parameters: [orderId],
        post: write({
          tag: "Orders",
          summary: "Assign or reassign the technician",
          description: "Admin only.",
          body: editBody(assignSchema),
          errors: ["BadRequest", "Unauthenticated", "Forbidden", "NotFound", "Conflict"],
        }),
      },
      "/api/orders/{id}/reschedule": {
        parameters: [orderId],
        post: write({
          tag: "Orders",
          summary: "Move the visit",
          description: "Admin only.",
          body: editBody(rescheduleSchema),
          errors: ["BadRequest", "Unauthenticated", "Forbidden", "NotFound", "Conflict"],
        }),
      },
      "/api/orders/{id}/start": {
        parameters: [orderId],
        post: write({
          tag: "Jobs",
          summary: "Start the job",
          description: "Assigned → In Progress. The assigned technician only.",
          errors: ["Unauthenticated", "Forbidden", "NotFound", "Conflict"],
        }),
      },
      "/api/orders/{id}/complete": {
        parameters: [orderId],
        post: write({
          tag: "Jobs",
          summary: "Mark the job done",
          description:
            "In Progress → Job Done. The technician's name and the time are stamped by the database. Photos are uploaded by the app, not this endpoint. Flags, the customer's WhatsApp message and staff notifications follow automatically.",
          body: fields(completeJobSchema("00000000-0000-4000-8000-000000000000"), {
            paymentMethod: { type: "string", enum: [...PAYMENT_METHODS] },
            receiptPath: {
              type: "string",
              description:
                "Only with a payment: the Storage path of a receipt the app uploaded, inside this order's folder (orders/{id}/…).",
            },
          }),
          errors: ["BadRequest", "Unauthenticated", "Forbidden", "NotFound", "Conflict"],
        }),
      },
      "/api/orders/{id}/review": {
        parameters: [orderId],
        post: write({
          tag: "Review",
          summary: "Approve or send back",
          description:
            "Manager only. `approve`: Job Done → Reviewed. `send_back` (with a reason): Job Done → In Progress.",
          body: fields(
            z.object({
              decision: z.enum(["approve", "send_back"]),
              reason: sendBackSchema.shape.reason.optional(),
            }),
          ),
          errors: ["BadRequest", "Unauthenticated", "Forbidden", "NotFound", "Conflict"],
        }),
      },
      "/api/orders/{id}/close": {
        parameters: [orderId],
        post: write({
          tag: "Review",
          summary: "Close the order",
          description: "Reviewed → Closed. A note is required when the payment was short.",
          body: fields(closeSchema),
          errors: ["BadRequest", "Unauthenticated", "Forbidden", "NotFound", "Conflict"],
        }),
      },
      "/api/orders/{id}/flags": {
        parameters: [orderId],
        post: write({
          tag: "Flags",
          summary: "Raise a flag",
          description: "Admin or manager, on any order.",
          body: fields(raiseSchema),
          success: 201,
          data: {
            type: "object",
            properties: { id: { type: "string", format: "uuid" }, message: { type: "string" } },
          },
          errors: ["BadRequest", "Unauthenticated", "Forbidden", "NotFound"],
        }),
      },
      "/api/flags/{id}/resolve": {
        parameters: [{ ...orderId, description: "The flag's id (a UUID)." }],
        post: write({
          tag: "Flags",
          summary: "Resolve a flag",
          description: "Staff only, with a note saying how it was resolved.",
          body: fields(resolveSchema),
          errors: ["BadRequest", "Unauthenticated", "Forbidden", "NotFound", "Conflict"],
        }),
      },
    },
    components: {
      securitySchemes: {
        sessionCookie: {
          type: "apiKey",
          in: "cookie",
          name: "sb-auth-token",
          description:
            "The Supabase session cookie the app sets when you sign in (its name ends in -auth-token). Your browser sends it.",
        },
      },
      schemas: {
        Message: { type: "object", properties: { message: { type: "string" } } },
        Error: {
          type: "object",
          required: ["ok", "error"],
          properties: {
            ok: { const: false },
            error: {
              type: "object",
              required: ["code", "message"],
              properties: {
                code: { type: "string", enum: [...ERROR_CODES] },
                message: { type: "string" },
                field: { type: "string" },
                fields: {
                  type: "object",
                  additionalProperties: { type: "string" },
                  description: "One message per invalid field (VALIDATION).",
                },
              },
            },
          },
        },
      },
      responses: {
        BadRequest: errorResponse("VALIDATION: a field is missing or invalid (see error.fields)."),
        Unauthenticated: errorResponse("UNAUTHENTICATED: sign in first."),
        Forbidden: errorResponse(
          "FORBIDDEN: your role may not do this, or the call came from another site.",
        ),
        NotFound: errorResponse("NOT_FOUND: no such record that you can see."),
        Conflict: errorResponse(
          "INVALID_TRANSITION: not allowed in the order's current status; or CONFLICT: it changed since you loaded it.",
        ),
      },
    },
  };
}
