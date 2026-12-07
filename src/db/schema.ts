// The data model: every table, enum, index and constraint in the database.
// drizzle-kit generates the migrations from this file (`npm run db:generate`); never write a
// migration by hand. Database code that a model cannot describe (functions, triggers, access
// policies, grants, storage and Realtime setup) lives in db/sql/ and is re-applied after every
// migrate. Money is integer sen; times are timestamptz and "day" logic uses Asia/Kuala_Lumpur.

import { sql } from "drizzle-orm";
import {
  bigint,
  boolean,
  check,
  date,
  foreignKey,
  index,
  integer,
  jsonb,
  pgEnum,
  pgSchema,
  pgTable,
  smallint,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { authUsers } from "drizzle-orm/supabase";

/** Internal tables and helpers, never exposed through the Data API. */
export const privateSchema = pgSchema("private");

const createdAt = () =>
  timestamp("created_at", { withTimezone: true, mode: "string" }).defaultNow().notNull();
const at = (name: string) => timestamp(name, { withTimezone: true, mode: "string" });

// ---------------------------------------------------------------- enums
export const userRole = pgEnum("user_role", ["admin", "technician", "manager"]);
export const orderStatus = pgEnum("order_status", [
  "new",
  "assigned",
  "in_progress",
  "job_done",
  "reviewed",
  "closed",
]);
export const flagSeverity = pgEnum("flag_severity", ["high", "medium", "low"]);
export const flagStatus = pgEnum("flag_status", ["open", "resolved"]);
export const flagSource = pgEnum("flag_source", ["auto", "manual"]);
export const paymentMethod = pgEnum("payment_method", ["cash", "transfer", "card", "qr"]);
export const auditVia = pgEnum("audit_via", ["ui", "ai", "system"]);
export const whatsappKind = pgEnum("whatsapp_kind", ["feedback", "tech_notify"]);

// ---------------------------------------------------------------- people
/** One row per Supabase Auth user: their role decides what they may see and do. */
export const profiles = pgTable(
  "profiles",
  {
    id: uuid().primaryKey(),
    fullName: text("full_name").notNull(),
    role: userRole().notNull(),
    phone: text(),
    isActive: boolean("is_active").default(true).notNull(),
    soundEnabled: boolean("sound_enabled").default(true).notNull(),
    createdAt: createdAt(),
  },
  (table) => [
    foreignKey({
      columns: [table.id],
      foreignColumns: [authUsers.id],
      name: "profiles_id_fkey",
    }).onDelete("cascade"),
    check("profiles_full_name_check", sql`(length(full_name) >= 1) AND (length(full_name) <= 80)`),
    check("profiles_phone_check", sql`phone ~ '^60[0-9]{8,10}$'::text`),
  ],
).enableRLS();

export const serviceTypes = pgTable(
  "service_types",
  {
    id: smallint().primaryKey().generatedAlwaysAsIdentity(),
    name: text().notNull(),
    active: boolean().default(true).notNull(),
  },
  (table) => [unique("service_types_name_key").on(table.name)],
).enableRLS();

// ---------------------------------------------------------------- orders
/** Last order number used on each Malaysia day: ORD-YYMMDD-#### comes from here. */
export const orderCounters = privateSchema.table("order_counters", {
  day: date().primaryKey(),
  lastValue: integer("last_value").notNull(),
});

export const orders = pgTable(
  "orders",
  {
    id: uuid().defaultRandom().primaryKey(),
    orderNo: text("order_no").notNull(),
    status: orderStatus().notNull(),
    customerName: text("customer_name").notNull(),
    customerPhone: text("customer_phone").notNull(),
    customerAddress: text("customer_address").notNull(),
    problemDescription: text("problem_description").notNull(),
    serviceTypeId: smallint("service_type_id").notNull(),
    quotedSen: integer("quoted_sen").notNull(),
    scheduledAt: at("scheduled_at").notNull(),
    technicianId: uuid("technician_id"),
    createdBy: uuid("created_by"),
    assignedBy: uuid("assigned_by"),
    adminNotes: text("admin_notes"),
    rescheduleCount: integer("reschedule_count").default(0).notNull(),
    createdAt: createdAt(),
    updatedAt: at("updated_at").defaultNow().notNull(),
    startedAt: at("started_at"),
    completedAt: at("completed_at"),
    reviewedAt: at("reviewed_at"),
    reviewedBy: uuid("reviewed_by"),
    closedAt: at("closed_at"),
    closedBy: uuid("closed_by"),
  },
  (table) => [
    index("orders_technician_scheduled_idx").on(table.technicianId, table.scheduledAt),
    index("orders_status_idx").on(table.status),
    index("orders_scheduled_idx").on(table.scheduledAt),
    index("orders_completed_idx")
      .on(table.completedAt)
      .where(sql`(completed_at IS NOT NULL)`),
    foreignKey({
      columns: [table.serviceTypeId],
      foreignColumns: [serviceTypes.id],
      name: "orders_service_type_id_fkey",
    }),
    foreignKey({
      columns: [table.technicianId],
      foreignColumns: [profiles.id],
      name: "orders_technician_id_fkey",
    }),
    foreignKey({
      columns: [table.createdBy],
      foreignColumns: [profiles.id],
      name: "orders_created_by_fkey",
    }),
    foreignKey({
      columns: [table.assignedBy],
      foreignColumns: [profiles.id],
      name: "orders_assigned_by_fkey",
    }),
    foreignKey({
      columns: [table.reviewedBy],
      foreignColumns: [profiles.id],
      name: "orders_reviewed_by_fkey",
    }),
    foreignKey({
      columns: [table.closedBy],
      foreignColumns: [profiles.id],
      name: "orders_closed_by_fkey",
    }),
    unique("orders_order_no_key").on(table.orderNo),
    check("orders_order_no_check", sql`order_no ~ '^ORD-[0-9]{6}-[0-9]{4}$'::text`),
    check(
      "orders_customer_name_check",
      sql`(length(customer_name) >= 1) AND (length(customer_name) <= 120)`,
    ),
    check("orders_customer_phone_check", sql`customer_phone ~ '^60[0-9]{8,10}$'::text`),
    check(
      "orders_customer_address_check",
      sql`(length(customer_address) >= 1) AND (length(customer_address) <= 200)`,
    ),
    check(
      "orders_problem_description_check",
      sql`(length(problem_description) >= 1) AND (length(problem_description) <= 2000)`,
    ),
    check("orders_quoted_sen_check", sql`quoted_sen >= 0`),
    check("orders_admin_notes_check", sql`length(admin_notes) <= 2000`),
    // Only a New order may be unassigned.
    check(
      "orders_technician_matches_status",
      sql`(status = 'new'::order_status) = (technician_id IS NULL)`,
    ),
  ],
).enableRLS();

// ---------------------------------------------------------------- job records
/** What the technician did; one per order (a job sent back is completed again). */
export const completions = pgTable(
  "completions",
  {
    orderId: uuid("order_id").primaryKey(),
    workDone: text("work_done").notNull(),
    extraSen: integer("extra_sen").default(0).notNull(),
    finalSen: integer("final_sen").notNull(),
    remarks: text(),
    technicianId: uuid("technician_id").notNull(),
    completedAt: at("completed_at").defaultNow().notNull(),
  },
  (table) => [
    foreignKey({
      columns: [table.orderId],
      foreignColumns: [orders.id],
      name: "completions_order_id_fkey",
    }).onDelete("cascade"),
    foreignKey({
      columns: [table.technicianId],
      foreignColumns: [profiles.id],
      name: "completions_technician_id_fkey",
    }),
    check(
      "completions_work_done_check",
      sql`(length(work_done) >= 1) AND (length(work_done) <= 2000)`,
    ),
    check("completions_extra_sen_check", sql`extra_sen >= 0`),
    check("completions_final_sen_check", sql`final_sen >= 0`),
    check("completions_remarks_check", sql`length(remarks) <= 2000`),
  ],
).enableRLS();

/** Photos, videos and PDFs in the job-files Storage bucket. */
export const attachments = pgTable(
  "attachments",
  {
    id: uuid().defaultRandom().primaryKey(),
    orderId: uuid("order_id").notNull(),
    storagePath: text("storage_path").notNull(),
    mime: text().notNull(),
    sizeBytes: integer("size_bytes").notNull(),
    uploadedBy: uuid("uploaded_by").notNull(),
    createdAt: createdAt(),
  },
  (table) => [
    index("attachments_order_idx").on(table.orderId),
    foreignKey({
      columns: [table.orderId],
      foreignColumns: [orders.id],
      name: "attachments_order_id_fkey",
    }).onDelete("cascade"),
    foreignKey({
      columns: [table.uploadedBy],
      foreignColumns: [profiles.id],
      name: "attachments_uploaded_by_fkey",
    }),
    unique("attachments_storage_path_key").on(table.storagePath),
    check("attachments_size_bytes_check", sql`size_bytes > 0`),
  ],
).enableRLS();

/** One payment record per job: re-completing a job that was sent back replaces it. */
export const payments = pgTable(
  "payments",
  {
    id: uuid().defaultRandom().primaryKey(),
    orderId: uuid("order_id").notNull(),
    amountSen: integer("amount_sen").notNull(),
    method: paymentMethod().notNull(),
    receiptPath: text("receipt_path"),
    recordedBy: uuid("recorded_by").notNull(),
    recordedAt: at("recorded_at").defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex("payments_order_key").on(table.orderId),
    index("payments_recorded_idx").on(table.recordedAt),
    foreignKey({
      columns: [table.orderId],
      foreignColumns: [orders.id],
      name: "payments_order_id_fkey",
    }).onDelete("cascade"),
    foreignKey({
      columns: [table.recordedBy],
      foreignColumns: [profiles.id],
      name: "payments_recorded_by_fkey",
    }),
    check("payments_amount_sen_check", sql`amount_sen > 0`),
  ],
).enableRLS();

// ---------------------------------------------------------------- flags & messages
export const flags = pgTable(
  "flags",
  {
    id: uuid().defaultRandom().primaryKey(),
    orderId: uuid("order_id").notNull(),
    ruleCode: text("rule_code"),
    severity: flagSeverity().notNull(),
    source: flagSource().notNull(),
    message: text().notNull(),
    status: flagStatus().default("open").notNull(),
    raisedBy: uuid("raised_by"),
    raisedAt: at("raised_at").defaultNow().notNull(),
    resolvedBy: uuid("resolved_by"),
    resolvedAt: at("resolved_at"),
    resolutionNote: text("resolution_note"),
  },
  (table) => [
    index("flags_order_idx").on(table.orderId),
    index("flags_open_idx")
      .on(table.severity, table.raisedAt)
      .where(sql`(status = 'open'::flag_status)`),
    index("flags_raised_idx").on(table.raisedAt),
    foreignKey({
      columns: [table.orderId],
      foreignColumns: [orders.id],
      name: "flags_order_id_fkey",
    }).onDelete("cascade"),
    foreignKey({
      columns: [table.raisedBy],
      foreignColumns: [profiles.id],
      name: "flags_raised_by_fkey",
    }),
    foreignKey({
      columns: [table.resolvedBy],
      foreignColumns: [profiles.id],
      name: "flags_resolved_by_fkey",
    }),
    check("flags_message_check", sql`(length(message) >= 1) AND (length(message) <= 300)`),
    check("flags_resolution_note_check", sql`length(resolution_note) <= 1000`),
    check(
      "flags_rule_matches_source",
      sql`(source = 'auto'::flag_source) = (rule_code IS NOT NULL)`,
    ),
    check(
      "flags_resolution_complete",
      sql`((status = 'open'::flag_status) AND (resolved_at IS NULL)) OR ((status = 'resolved'::flag_status) AND (resolved_at IS NOT NULL) AND (resolution_note IS NOT NULL))`,
    ),
  ],
).enableRLS();

/** WhatsApp texts and their wa.me links; a person taps Send. */
export const whatsappMessages = pgTable(
  "whatsapp_messages",
  {
    id: uuid().defaultRandom().primaryKey(),
    orderId: uuid("order_id").notNull(),
    kind: whatsappKind().notNull(),
    toPhone: text("to_phone").notNull(),
    body: text().notNull(),
    link: text().notNull(),
    createdAt: createdAt(),
    sentAt: at("sent_at"),
    sentBy: uuid("sent_by"),
  },
  (table) => [
    index("whatsapp_order_idx").on(table.orderId),
    foreignKey({
      columns: [table.orderId],
      foreignColumns: [orders.id],
      name: "whatsapp_messages_order_id_fkey",
    }).onDelete("cascade"),
    foreignKey({
      columns: [table.sentBy],
      foreignColumns: [profiles.id],
      name: "whatsapp_messages_sent_by_fkey",
    }),
  ],
).enableRLS();

/** The bell: one row per recipient, delivered live through Realtime. */
export const notifications = pgTable(
  "notifications",
  {
    id: uuid().defaultRandom().primaryKey(),
    recipientId: uuid("recipient_id").notNull(),
    orderId: uuid("order_id"),
    type: text().notNull(),
    severity: flagSeverity(),
    payload: jsonb().default({}).notNull(),
    createdAt: createdAt(),
    readAt: at("read_at"),
  },
  (table) => [
    index("notifications_recipient_idx").on(table.recipientId, table.createdAt.desc().nullsFirst()),
    foreignKey({
      columns: [table.recipientId],
      foreignColumns: [profiles.id],
      name: "notifications_recipient_id_fkey",
    }).onDelete("cascade"),
    foreignKey({
      columns: [table.orderId],
      foreignColumns: [orders.id],
      name: "notifications_order_id_fkey",
    }).onDelete("cascade"),
  ],
).enableRLS();

// ---------------------------------------------------------------- audit & config
/** Every insert, update and delete on the main tables, written by triggers (db/sql). */
export const auditLog = pgTable(
  "audit_log",
  {
    id: bigint({ mode: "number" }).primaryKey().generatedAlwaysAsIdentity(),
    tableName: text("table_name").notNull(),
    recordId: uuid("record_id"),
    orderId: uuid("order_id"),
    action: text().notNull(),
    actorId: uuid("actor_id"),
    before: jsonb(),
    after: jsonb(),
    reason: text(),
    via: auditVia().default("ui").notNull(),
    createdAt: createdAt(),
  },
  (table) => [
    index("audit_order_idx").on(table.orderId, table.id),
    index("audit_created_idx").on(table.createdAt.desc().nullsFirst()),
    index("audit_log_created_idx").on(table.createdAt),
  ],
).enableRLS();

/** Tunable thresholds, e.g. flag.over_quote_pct; read by the flag rules. */
export const appConfig = pgTable("app_config", {
  key: text().primaryKey(),
  value: jsonb().notNull(),
}).enableRLS();

// ---------------------------------------------------------------- AI assistant
/** One row per question, for the hourly quota and the tools each answer used. */
export const aiRequests = pgTable(
  "ai_requests",
  {
    id: bigint({ mode: "number" }).primaryKey().generatedAlwaysAsIdentity(),
    userId: uuid("user_id").notNull(),
    status: text().notNull(),
    toolsUsed: jsonb("tools_used").default([]).notNull(),
    createdAt: createdAt(),
  },
  (table) => [
    index("ai_requests_user_idx").on(table.userId, table.createdAt.desc().nullsFirst()),
    foreignKey({
      columns: [table.userId],
      foreignColumns: [profiles.id],
      name: "ai_requests_user_id_fkey",
    }).onDelete("cascade"),
  ],
).enableRLS();

/** Questions a guardrail stage refused; managers can read them. */
export const aiBlockedLog = pgTable(
  "ai_blocked_log",
  {
    id: bigint({ mode: "number" }).primaryKey().generatedAlwaysAsIdentity(),
    userId: uuid("user_id"),
    role: userRole(),
    stage: text().notNull(),
    reason: text().notNull(),
    input: text().notNull(),
    createdAt: createdAt(),
  },
  (table) => [
    index("ai_blocked_log_created_idx").on(table.createdAt.desc().nullsFirst()),
    foreignKey({
      columns: [table.userId],
      foreignColumns: [profiles.id],
      name: "ai_blocked_log_user_id_fkey",
    }).onDelete("set null"),
  ],
).enableRLS();
