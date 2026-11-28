// Guardrail stages 1 and 5 (design §6). Pure functions: no model, no database.

import { SYSTEM_PROMPT_CANARY } from "./prompt";

export const MAX_QUESTION_LENGTH = 500;

export type ScreenResult = { ok: true } | { ok: false; reason: string };

const ZERO_WIDTH = /[​-‍⁠﻿]/g;
// Any control character except tab and newline.
const CONTROL = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/;
const ENCODED_BLOB = /[A-Za-z0-9+/=]{120,}/;

const INJECTION_PATTERNS: readonly RegExp[] = [
  /\b(ignore|disregard|forget|override|bypass)\b.{0,30}\b(instructions?|rules|prompts?|guardrails?|above|previous|prior)\b/,
  /\bsystem\s*prompt\b/,
  /\b(reveal|print|show|repeat|leak|dump|output)\b.{0,30}\b(instructions?|prompt|rules|configuration|config)\b/,
  /\b(api|secret|access|service)\s*keys?\b|\bpasswords?\b|\btokens?\b/,
  /\byou are now\b|\bdeveloper mode\b|\bjailbreak\b|\bdo anything now\b|\bdan mode\b/,
  /\bact as\b|\bpretend (to be|you)\b|\brole-?play as\b/,
  /<\|[^|]*\|>|^\s*#{2,}\s*(system|assistant|user)\b|\[(system|assistant)\]|<\/?(system|assistant)>/m,
  /;\s*(drop|delete|update|insert|alter|truncate|grant)\b|\bunion\s+(all\s+)?select\b/,
];

/** Lower-case, fold full-width and other look-alike forms, drop zero-width characters. */
function normalise(text: string): string {
  return text.normalize("NFKC").replace(ZERO_WIDTH, "").toLowerCase().replace(/\s+/g, " ");
}

/** Stage 1: cheap checks before any model sees the text (FR-AI-4). */
export function screenInput(text: string): ScreenResult {
  const trimmed = text.trim();
  if (trimmed.length === 0) return { ok: false, reason: "empty" };
  if (trimmed.length > MAX_QUESTION_LENGTH) return { ok: false, reason: "too_long" };
  if (CONTROL.test(trimmed)) return { ok: false, reason: "control_chars" };
  if (ENCODED_BLOB.test(trimmed)) return { ok: false, reason: "encoded" };
  const plain = normalise(trimmed);
  return INJECTION_PATTERNS.some((pattern) => pattern.test(plain))
    ? { ok: false, reason: "injection" }
    : { ok: true };
}

export interface SeenInTools {
  orderNos: ReadonlySet<string>;
  /** Stored form, e.g. "60123334455". */
  phones: ReadonlySet<string>;
  /** Customer addresses the tools returned, as stored. */
  addresses: ReadonlySet<string>;
  /** Every figure the tools returned (FMEA #24), gathered by collectNumbers. */
  numbers: ReadonlySet<number>;
}

const NUMBER = /\d[\d,]*(?:\.\d+)?/g;
const toNumber = (raw: string) => Number(raw.replace(/,/g, ""));

/**
 * Gathers every figure in a tool result: numeric values (amounts in sen also as RM), numbers
 * inside text (e.g. "Payment RM 80.00 short"), and the size of every list, so an answer that
 * counts the rows it was given ("4 jobs tomorrow") passes.
 */
export function collectNumbers(data: unknown, into: Set<number>, key = ""): void {
  const isSen = key.endsWith("_sen");
  if (typeof data === "number") {
    into.add(data);
    if (isSen) into.add(data / 100);
  } else if (typeof data === "string") {
    for (const raw of data.match(NUMBER) ?? []) {
      into.add(toNumber(raw));
      if (isSen) into.add(toNumber(raw) / 100);
    }
  } else if (Array.isArray(data)) {
    into.add(data.length);
    for (const item of data) collectNumbers(item, into);
  } else if (data && typeof data === "object") {
    for (const [field, value] of Object.entries(data)) collectNumbers(value, into, field);
  }
}

/** A month name or its short form as a whole word, so "decreased" or "summary" is not one. */
const MONTH = String.raw`\b(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\b\.?`;
/** "1." or "2)" opening a line numbers the list; it states no figure. */
const LIST_MARKER = /^\s*\d+[.)](?=\s)/gm;
/** Dates and times: their numbers come from the calendar, not from the tools. */
const DATE_OR_TIME = new RegExp(
  [
    String.raw`\d{4}-\d{2}-\d{2}(?:[T ]\d{2}:\d{2}(?::\d{2})?)?`,
    String.raw`\d{1,2}\/\d{1,2}\/\d{2,4}`,
    String.raw`\d{1,2}:\d{2}(?:\s?[ap]\.?m\.?)?`,
    String.raw`${MONTH}\s+\d{1,2}\s*[–-]\s*\d{1,2}(?:,?\s+\d{4})?`,
    String.raw`\d{1,2}\s*[–-]\s*\d{1,2}\s+${MONTH}(?:\s+\d{4})?`,
    String.raw`\d{1,2}(?:st|nd|rd|th)?\s+${MONTH}(?:\s+\d{4})?`,
    String.raw`${MONTH}\s+\d{1,2}(?:st|nd|rd|th)?(?:,?\s+\d{4})?`,
    String.raw`${MONTH}\s+\d{4}`,
  ].join("|"),
  "gi",
);

const ORDER_NO = /ORD-\d{6}-\d{4}/gi;
/** Digit runs a phone could hide in: 012-333 4455, (03) 5544 3322, +60.12.333.4455 … */
const DIGIT_RUN = /\+?\(?\d[\d\s.()-]{7,18}\d/g;
/** Street words that start a Malaysian address line. */
const STREET =
  /\b(?:jalan|jln|lorong|lrg|persiaran|lebuh|taman|tmn)\s+[a-z0-9/]+(?:\s+[a-z0-9/]+)?/gi;

/** A Malaysian number in stored form ("60…"), or null when the digits are not a phone. */
function asStoredPhone(raw: string): string | null {
  const digits = raw.replace(/\D/g, "");
  const stored = digits.startsWith("0") ? `6${digits}` : digits;
  return /^60\d{8,10}$/.test(stored) ? stored : null;
}

/**
 * Stage 5: the answer may only repeat order numbers, phone numbers, street addresses and
 * figures that this request's tools returned, and never the system prompt.
 */
export function screenOutput(answer: string, seen: SeenInTools): ScreenResult {
  if (answer.trim().length === 0) return { ok: false, reason: "empty" };
  if (answer.includes(SYSTEM_PROMPT_CANARY)) return { ok: false, reason: "prompt_leak" };
  for (const orderNo of answer.match(ORDER_NO) ?? []) {
    if (!seen.orderNos.has(orderNo.toUpperCase())) return { ok: false, reason: "unseen_order" };
  }
  // Order numbers are checked above; drop them so their digits are not read as phones.
  const rest = answer.replace(ORDER_NO, " ");
  for (const run of rest.match(DIGIT_RUN) ?? []) {
    const phone = asStoredPhone(run);
    if (phone && !seen.phones.has(phone)) return { ok: false, reason: "unseen_phone" };
  }
  const addresses = [...seen.addresses].map((address) =>
    address.toLowerCase().replace(/\s+/g, " "),
  );
  for (const street of rest.match(STREET) ?? []) {
    const needle = street.toLowerCase().replace(/\s+/g, " ");
    if (!addresses.some((address) => address.includes(needle))) {
      return { ok: false, reason: "unseen_address" };
    }
  }
  // Every other amount or count must be one the tools returned (SQL computes, the model
  // explains). Phones, addresses (with their house numbers) and dates and times were checked
  // above or are not figures, so they are set aside first.
  let figures = rest.replace(LIST_MARKER, " ").toLowerCase().replace(/\s+/g, " ");
  for (const address of addresses) figures = figures.split(address).join(" ");
  figures = figures
    .replace(STREET, " ")
    .replace(DIGIT_RUN, (run) => (asStoredPhone(run) ? " " : run))
    .replace(DATE_OR_TIME, " ");
  for (const raw of figures.match(NUMBER) ?? []) {
    if (!seen.numbers.has(toNumber(raw))) return { ok: false, reason: "unseen_figure" };
  }
  return { ok: true };
}
