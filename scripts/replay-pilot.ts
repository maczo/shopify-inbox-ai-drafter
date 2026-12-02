/**
 * Replays all 120 shopper questions through the real inbox endpoints and
 * records both artefacts the measurement needs:
 *
 *   pilot/responses.jsonl  the full draft response for every question
 *   pilot/events.jsonl     the two events, as the tracking plan defines them
 *
 *   npm run pilot                 # all 120
 *   npm run pilot -- --limit=3    # first 3, for a smoke check
 *
 * Requires the server running with the flag ON for the dev store:
 *   npm run build && npm start      # terminal 1
 *   npm run pilot                   # terminal 2
 *
 * If the flag is off, the server returns 503 and this script stops without
 * writing a log. A pilot with no gate is not a pilot.
 *
 * The draft is generated once, by POST /api/inbox/draft, and the outcome is
 * recorded by POST /api/inbox/action — the same two endpoints the merchant UI
 * calls. Sendability is decided by lib/sendable.ts, the same rule the grading
 * report uses, so there is no second definition of "a merchant would send it".
 */
import { readFileSync, writeFileSync, appendFileSync, mkdirSync, existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { buildEvent, type PilotEvent } from "../lib/analytics.ts";
import { isSendable } from "../lib/sendable.ts";

// A pilot is a measurement. Capturing nowhere would produce a run that looks
// complete and proves nothing, so only the real sink is allowed here.
if (
  process.env.PILOT_CAPTURE !== undefined &&
  process.env.PILOT_CAPTURE !== "posthog"
) {
  console.error("refusing to run a pilot without capture");
  process.exit(1);
}

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const BASE = process.env.BASE_URL ?? "http://localhost:3000";
const STORE = "inbox-ai-dev-store";
const OUT_DIR = join(root, "pilot");
const EVENTS = join(OUT_DIR, "events.jsonl");
const RESPONSES = join(OUT_DIR, "responses.jsonl");

type Question = { id: string; productId: string; text: string };
type Product = { id: string; docText: string };

const ENV_FILE = join(root, ".env.local");
if (existsSync(ENV_FILE)) process.loadEnvFile(ENV_FILE);

const products = JSON.parse(
  readFileSync(join(root, "data/products.json"), "utf8"),
) as Product[];
const docById = new Map(products.map((p) => [p.id, p.docText]));

const allQuestions = JSON.parse(
  readFileSync(join(root, "data/questions.json"), "utf8"),
) as Question[];

const limitArg = process.argv.find((a) => a.startsWith("--limit="));
const limit = limitArg ? Number(limitArg.slice("--limit=".length)) : allQuestions.length;
const questions = Number.isFinite(limit)
  ? allQuestions.slice(0, Math.max(0, limit))
  : allQuestions;

const primaryModel = process.env.OPENROUTER_DRAFTER_MODEL?.trim() ?? "";
if (!primaryModel) {
  console.error("OPENROUTER_DRAFTER_MODEL is not set; the plan requires model_id from it.");
  process.exit(1);
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const retryable = (s: number) => s === 429 || s >= 500;

type Drafted = {
  questionId: string;
  verdict: string;
  draft: string;
  merchantNote: string;
  evidence: { quote: string; field: string; ok: boolean }[];
  productId: string;
  productTitle: string;
  downgraded: boolean;
  model: string;
  ms: number;
  error?: string;
  reason?: string;
};

/* ------------------------------------------------------------------ HTTP */

async function post(path: string, body: unknown): Promise<Response> {
  return fetch(`${BASE}${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

async function draft(q: Question): Promise<Drafted> {
  let last = "";
  for (let attempt = 0; attempt < 5; attempt++) {
    const res = await post("/api/inbox/draft", {
      questionId: q.id,
      storeId: STORE,
    });

    if (res.status === 503) {
      const body = (await res.json().catch(() => ({}))) as { reason?: string };
      throw new Error(
        `FLAG_OFF: ${body.reason ?? "drafter disabled"} — refusing to log a pilot without the gate`,
      );
    }
    if (res.ok) return (await res.json()) as Drafted;

    last = `HTTP ${res.status}`;
    if (!retryable(res.status)) break;
    await sleep(1500 * 2 ** attempt);
  }
  throw new Error(last || "draft failed");
}

async function recordOutcome(
  q: Question,
  r: Drafted,
  sendable: boolean,
): Promise<PilotEvent> {
  const payload = {
    questionId: q.id,
    action: sendable ? "send_unchanged" : "discard",
    draftText: r.draft,
    sentText: sendable ? r.draft : null,
    modelId: r.model,
    storeId: STORE,
  };

  let last = "";
  for (let attempt = 0; attempt < 5; attempt++) {
    const res = await post("/api/inbox/action", payload);

    if (res.status === 503) {
      const body = (await res.json().catch(() => ({}))) as { reason?: string };
      throw new Error(`FLAG_OFF: ${body.reason ?? "drafter disabled"}`);
    }
    if (res.ok) {
      const body = (await res.json()) as { event: PilotEvent };
      return body.event;
    }

    last = `HTTP ${res.status}`;
    if (!retryable(res.status)) break;
    await sleep(1500 * 2 ** attempt);
  }
  throw new Error(last || "action failed");
}

/* ------------------------------------------------------------------- run */

mkdirSync(OUT_DIR, { recursive: true });
writeFileSync(RESPONSES, "");

const events: PilotEvent[] = [];
const failures: string[] = [];
let fallbackUsed = 0;
let sent = 0;

async function runOne(q: Question) {
  const r = await draft(q);

  if (r.model !== primaryModel) fallbackUsed++;

  // The full response is the evidence the grading report judges. Append it
  // before the outcome so a question that drafted is never lost from the set.
  appendFileSync(RESPONSES, `${JSON.stringify(r)}\n`, "utf8");

  const created = buildEvent({
    event: "ai_draft_created",
    questionId: q.id,
    productId: q.productId,
    draftText: r.draft,
    sentText: null,
    modelId: r.model,
  });
  events.push(created);

  const sendable = isSendable(r, docById.get(q.productId) ?? "");
  const outcome = await recordOutcome(q, r, sendable);
  events.push(outcome);

  if (sendable) sent++;
  console.log(
    `${sendable ? "sent  " : "DISCARD"} ${q.id} ${q.productId} ${r.verdict} ${r.draft.slice(0, 60).replace(/\s+/g, " ")}`,
  );
}

async function pool<T>(items: T[], concurrency: number, fn: (item: T) => Promise<void>) {
  let cursor = 0;
  await Promise.all(
    Array.from({ length: Math.min(concurrency, items.length) }, async () => {
      while (cursor < items.length) {
        const item = items[cursor++];
        try {
          await fn(item);
        } catch (error) {
          const message = error instanceof Error ? error.message : "failed";
          if (message.startsWith("FLAG_OFF")) {
            console.error("\n" + message);
            process.exit(2);
          }
          failures.push(`${(item as Question).id}: ${message}`);
          console.error(`ERROR ${(item as Question).id}: ${message}`);
        }
      }
    }),
  );
}

console.log(`replaying ${questions.length} questions against ${BASE} as store ${STORE}`);
await pool(questions, 3, runOne);

events.sort((a, b) =>
  a.question_id === b.question_id
    ? a.event === "ai_draft_created"
      ? -1
      : 1
    : a.question_id.localeCompare(b.question_id),
);

writeFileSync(EVENTS, events.map((e) => JSON.stringify(e)).join("\n") + "\n");

const count = (name: string) => events.filter((e) => e.event === name).length;
console.log("\n--- replay summary ---");
console.log(`questions attempted : ${questions.length}`);
console.log(`errors              : ${failures.length}`);
console.log(`ai_draft_created    : ${count("ai_draft_created")}`);
console.log(`sent_unchanged      : ${count("ai_draft_sent_unchanged")}`);
console.log(`sent_edited         : ${count("ai_draft_sent_edited")}`);
console.log(`discarded           : ${count("ai_draft_discarded")}`);
console.log(`fallback model used : ${fallbackUsed}`);
console.log(`events written      : ${EVENTS}`);
console.log(`responses written   : ${RESPONSES}`);

if (failures.length) {
  console.log("\nfailures:");
  for (const f of failures.slice(0, 20)) console.log("  " + f);
}
