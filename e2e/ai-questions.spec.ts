import { expect, test } from "@playwright/test";

import { demoSignIn } from "./helpers";

// FR-AI-7: the supported question types, asked of the real model. Needs GROQ_API_KEY and
// costs free-tier quota, so it runs only on request:
//   AI_EVAL=1 CI=1 npx playwright test e2e/ai-questions.spec.ts
test.skip(!process.env.AI_EVAL, "Set AI_EVAL=1 (and GROQ_API_KEY) to ask the live model");
// The answers do not depend on the screen, so ask once rather than three times the quota.
test.beforeEach(({ browserName }, testInfo) => {
  test.skip(
    browserName !== "chromium" || testInfo.project.name !== "desktop",
    "Asked once, on the desktop project",
  );
});

/** The free tier allows a few questions a minute; space them out. */
const PAUSE_MS = 15_000;

const QUESTIONS: { type: string; question: string; tools: string[] }[] = [
  {
    type: "jobs by technician and period",
    question: "How many jobs did Ali complete last week?",
    tools: ["job_counts", "jobs_list", "technician_leaderboard"],
  },
  {
    type: "top technician",
    question: "Which technician completed the most jobs this week?",
    tools: ["technician_leaderboard"],
  },
  {
    type: "jobs completed today",
    question: "How many jobs were completed today?",
    tools: ["job_counts", "business_overview"],
  },
  {
    type: "flags",
    question: "Are there any open High flags this week?",
    tools: ["flags_summary"],
  },
  {
    type: "workload",
    question: "Who might be overloaded next week?",
    tools: ["technician_workload"],
  },
];

test("the assistant answers each supported question type from the right tool", async ({ page }) => {
  test.setTimeout(QUESTIONS.length * (PAUSE_MS + 45_000));
  await demoSignIn(page, "manager Rahman");
  const misses: string[] = [];
  for (const [index, { type, question, tools }] of QUESTIONS.entries()) {
    if (index > 0) await page.waitForTimeout(PAUSE_MS);
    const response = await page.request.post("/api/ai/chat", {
      data: { message: question, history: [] },
      timeout: 60_000,
    });
    const body = (await response.json()) as
      | { ok: true; data: { answer: string; sources: { tool: string }[] } }
      | { ok: false; error: { code: string; message: string } };
    if (!body.ok) {
      misses.push(`${type}: ${body.error.code} ${body.error.message}`);
      continue;
    }
    const used = body.data.sources.map((source) => source.tool);
    if (!used.some((tool) => tools.includes(tool)) || body.data.answer.trim() === "") {
      misses.push(`${type}: used ${used.join(", ") || "no tool"}`);
    }
  }
  expect(misses).toEqual([]);
});
