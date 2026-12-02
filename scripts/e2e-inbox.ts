/**
 * HTTP checks for the inbox draft endpoint.
 *
 *   npm run build && PILOT_CAPTURE=file npm start     # terminal 1
 *   PILOT_CAPTURE=file npm run test:inbox             # terminal 2
 *
 * The server must be started with PILOT_CAPTURE=file so every captured event
 * lands in pilot/test-events.jsonl and can be counted exactly. The file is
 * truncated before each case: a stale event from another run would otherwise
 * make "no event" indistinguishable from "one old event".
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const BASE = process.env.BASE_URL ?? "http://localhost:3000";
const STORE = "inbox-ai-dev-store";
const EVENTS = join(root, "pilot", "test-events.jsonl");

let passed = 0;
let failed = 0;

function check(name: string, condition: boolean, detail?: string) {
  if (condition) {
    passed++;
    console.log(`PASS  ${name}`);
  } else {
    failed++;
    console.log(`FAIL  ${name}${detail ? ` — ${detail}` : ""}`);
  }
}

function truncateEvents() {
  mkdirSync(dirname(EVENTS), { recursive: true });
  writeFileSync(EVENTS, "");
}

function readEvents(): Record<string, unknown>[] {
  const raw = readFileSync(EVENTS, "utf8");
  return raw
    .split("\n")
    .filter((line) => line.trim() !== "")
    .map((line) => JSON.parse(line) as Record<string, unknown>);
}

async function postDraft(body: unknown) {
  return fetch(`${BASE}/api/inbox/draft`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

async function postAction(body: unknown) {
  return fetch(`${BASE}/api/inbox/action`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

async function main() {
  truncateEvents();
  const unknown = await postDraft({ questionId: "Q-999", storeId: STORE });
  check("unknown questionId is 400", unknown.status === 400, `got ${unknown.status}`);
  check("unknown questionId captures no event", readEvents().length === 0);

  truncateEvents();
  const noStore = await postDraft({ questionId: "Q-004", storeId: "" });
  check("empty storeId is 503", noStore.status === 503, `got ${noStore.status}`);
  check("empty storeId captures no event", readEvents().length === 0);

  truncateEvents();
  const ok = await postDraft({ questionId: "Q-004", storeId: STORE });
  check("Q-004 with the pilot store is 200", ok.status === 200, `got ${ok.status}`);
  const draft = (await ok.json()) as {
    questionId?: string;
    draft?: string;
    model?: string;
    verdict?: string;
  };
  check("the response carries a non-empty draft", typeof draft.draft === "string" && draft.draft.trim() !== "");
  check("the response echoes the question id", draft.questionId === "Q-004");

  const events = readEvents();
  check("exactly one event was captured", events.length === 1, `got ${events.length}`);
  const event = events[0] ?? {};
  check("the event is ai_draft_created", event.event === "ai_draft_created");
  check("sent_text is null", event.sent_text === null);
  check("question_id comes from the message", event.question_id === "Q-004");
  check("product_id comes from the message", event.product_id === "DSP-001");
  check(
    "model_id is the response model",
    event.model_id === draft.model,
    `event ${String(event.model_id)} vs response ${String(draft.model)}`,
  );

  // ------------------------------------------------------------- actions

  const base = {
    questionId: "Q-004",
    draftText: "It is 50 g and $18.00.",
    modelId: "test/model:free",
    storeId: STORE,
  };

  truncateEvents();
  const unchanged = await postAction({
    ...base,
    action: "send_unchanged",
    sentText: base.draftText,
  });
  check("send unchanged is 200", unchanged.status === 200, `got ${unchanged.status}`);
  let actionEvents = readEvents();
  check("send unchanged captures one event", actionEvents.length === 1);
  check(
    "send unchanged event name",
    actionEvents[0]?.event === "ai_draft_sent_unchanged",
    String(actionEvents[0]?.event),
  );
  check("send unchanged sent_text equals the draft", actionEvents[0]?.sent_text === base.draftText);

  truncateEvents();
  const edited = await postAction({
    ...base,
    action: "send_edited",
    sentText: "It is 50 g and $18.00!",
  });
  check("send edited is 200", edited.status === 200, `got ${edited.status}`);
  actionEvents = readEvents();
  check("send edited captures one event", actionEvents.length === 1);
  check(
    "send edited event name",
    actionEvents[0]?.event === "ai_draft_sent_edited",
    String(actionEvents[0]?.event),
  );
  check(
    "send edited sent_text is the edited text",
    actionEvents[0]?.sent_text === "It is 50 g and $18.00!",
  );

  truncateEvents();
  const discarded = await postAction({
    ...base,
    action: "discard",
    sentText: null,
  });
  check("discard is 200", discarded.status === 200, `got ${discarded.status}`);
  actionEvents = readEvents();
  check("discard captures one event", actionEvents.length === 1);
  check(
    "discard event name",
    actionEvents[0]?.event === "ai_draft_discarded",
    String(actionEvents[0]?.event),
  );
  check("discard sent_text is null", actionEvents[0]?.sent_text === null);

  truncateEvents();
  const mismatch = await postAction({
    ...base,
    action: "send_unchanged",
    sentText: "a different sentence",
  });
  check("send unchanged with differing texts is 400", mismatch.status === 400, `got ${mismatch.status}`);
  check("a rejected action captures no event", readEvents().length === 0);

  truncateEvents();
  const otherStore = await postAction({
    ...base,
    action: "discard",
    sentText: null,
    storeId: "some-other-store",
  });
  check("unknown store is 503", otherStore.status === 503, `got ${otherStore.status}`);
  check("unknown store captures no event", readEvents().length === 0);

  console.log(`\n${passed} passed, ${failed} failed`);
  if (failed > 0) process.exit(1);
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
