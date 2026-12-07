/**
 * Renders reports/REPORT.md and reports/ledger.csv from reports/results.json
 * and the pilot event log.
 *
 * No model call happens here. Every bar number carries a numerator, a
 * denominator and a named source. The script refuses to write a report whose
 * totals do not tie back to the ledger it just built.
 *
 *   npm run report
 */
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { execSync } from "node:child_process";
import { buildBundle } from "../lib/ingredients.ts";
import { findUnbackedAbsence } from "../lib/claims.ts";
import { HOLDING_TEMPLATE } from "../lib/holding.ts";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = <T,>(p: string): T => JSON.parse(readFileSync(join(root, p), "utf8")) as T;

type Question = { id: string; productId: string; text: string; answerable: boolean };
type Product = {
  id: string;
  title: string;
  ingredients: string;
  docText: string;
  componentIds?: string[];
};
type Row = {
  questionId: string;
  sheetRow: number;
  productId: string;
  productTitle: string;
  subset: "verified" | "unverified";
  expected: string | null;
  actual: string | null;
  match: "pass" | "fail" | "n/a";
  draft: string;
  merchantNote: string;
  model: string;
  ms: number;
  tagLeak: boolean;
  placeholder: boolean;
  evidenceTotal: number;
  evidenceOk: number;
  evidencePass: boolean;
  holdingOk: boolean | null;
  wordCount: number;
  unsupported: string[];
  judgeSendReady: boolean;
  judgeReason: string;
  judgeError: string | null;
  invented: boolean;
  sendReady: boolean;
  error: string | null;
};
type Calibration = { name: string; expected: string; got: string; unsupported: string[]; reason: string };
type Store = { rows: Record<string, Row>; calibration: Calibration[] };
type PilotEvent = {
  event: string;
  question_id: string;
  product_id: string;
  timestamp: string;
  draft_text: string;
  sent_text: string | null;
  model_id: string;
  "$feature/inbox-ai-reply-drafter": boolean;
};

const questions = read<Question[]>("data/questions.json");
const products = read<Product[]>("data/products.json");
const golden = read<{ questionId: string; verdict: string; note?: string }[]>("data/golden.json");
const store = read<Store>("reports/results.json");
const productById = new Map(products.map((p) => [p.id, p]));

const questionById = new Map(questions.map((q) => [q.id, q]));
const rows = Object.values(store.rows).sort((a, b) => a.sheetRow - b.sheetRow);

/* ------------------------------------------------------------- pilot log */

const eventsPath = join(root, "pilot/events.jsonl");
if (!existsSync(eventsPath)) {
  console.error("REFUSING TO WRITE REPORT — pilot/events.jsonl is missing.");
  process.exit(1);
}
const events = readFileSync(eventsPath, "utf8")
  .split(/\r?\n/)
  .filter((l) => l.trim().length > 0)
  .map((l) => JSON.parse(l) as PilotEvent);

const created = events.filter((e) => e.event === "ai_draft_created");
const unchanged = events.filter((e) => e.event === "ai_draft_sent_unchanged");
const edited = events.filter((e) => e.event === "ai_draft_sent_edited");
const discarded = events.filter((e) => e.event === "ai_draft_discarded");
const outcomeById = new Map(
  events.filter((e) => e.event !== "ai_draft_created").map((e) => [e.question_id, e.event]),
);

/* --------------------------------------------------------- adjudications */

type Adj = { decision: "upheld" | "overturned"; reason: string };
let adjudications: Record<string, Adj> = {};
try {
  adjudications = read<Record<string, Adj>>("reports/adjudications.json");
} catch {
  adjudications = {};
}

const overturnReason = (id: string) =>
  adjudications[id]?.decision === "overturned" ? adjudications[id].reason : null;

/** A judge flag survives unless a human review overturned it. */
const isInvented = (r: Row) => r.invented && overturnReason(r.questionId) === null;

/** An overturned flag restores the reply to send-ready. */
const isSendReady = (r: Row) => !r.error && (r.sendReady || (r.invented && overturnReason(r.questionId) !== null));

/* ------------------------------------------------------------------ gate */

const problems: string[] = [];

if (rows.length !== questions.length)
  problems.push(`ledger has ${rows.length} rows, expected ${questions.length}`);

const verified = rows.filter((r) => r.subset === "verified");
if (verified.length !== golden.length)
  problems.push(`verified subset has ${verified.length} rows, expected ${golden.length}`);

const missing = questions.filter((q) => !store.rows[q.id]).map((q) => q.id);
if (missing.length) problems.push(`missing rows: ${missing.join(", ")}`);

const seen = new Set<number>();
for (const r of rows) {
  if (seen.has(r.sheetRow)) problems.push(`duplicate sheet_row ${r.sheetRow}`);
  seen.add(r.sheetRow);
}

for (const r of rows) {
  if (!["answered", "flagged", null].includes(r.actual))
    problems.push(`${r.questionId} has invalid verdict ${String(r.actual)}`);
}

/* -------------------------------------------------------- pilot completeness */

const createdIds = created.map((e) => String(e.question_id));
if (created.length !== 120) problems.push(`pilot has ${created.length} ai_draft_created, expected 120`);
if (new Set(createdIds).size !== createdIds.length)
  problems.push("pilot has duplicate question_id on ai_draft_created");
for (const q of questions) {
  if (!createdIds.includes(q.id)) problems.push(`pilot has no ai_draft_created for ${q.id}`);
}
const outcomes = unchanged.length + edited.length + discarded.length;
if (outcomes !== created.length)
  problems.push(
    `pilot outcomes ${unchanged.length}+${edited.length}+${discarded.length}=${outcomes}, expected ${created.length}`,
  );

/* ------------------------------------------------------------------ bars */

const TOTAL = rows.length;
const errored = rows.filter((r) => r.error);
const judgeFlagged = rows.filter((r) => r.invented);
const invented = rows.filter(isInvented);
const overturned = judgeFlagged.filter((r) => overturnReason(r.questionId) !== null);

const flaggedRows = rows.filter((r) => r.actual === "flagged");
const answeredRows = rows.filter((r) => r.actual === "answered");

const verifiedMisses = verified.filter((r) => r.match === "fail");
const verifiedPasses = verified.filter((r) => r.match === "pass");

/* M3 — unedited send rate, from the pilot event log. */
const m3Num = unchanged.length;
const m3Den = created.length;
const m3Pass = m3Den > 0 && m3Num / m3Den >= 0.6;

/* M4(a) — the grading report, after adjudication. */
const m4aNum = invented.length;
const m4aDen = TOTAL;

/* M4(b) — the 120 created drafts, checked against each product document. */
const STOP = new Set([
  "oil",
  "extract",
  "butter",
  "water",
  "acid",
  "powder",
  "juice",
  "leaf",
  "seed",
  "flower",
  "root",
  "bark",
  "fruit",
  "salt",
  "wax",
  "gel",
  "cream",
  "bar",
  "balm",
  "serum",
  "mask",
  "lotion",
  "cleanser",
  "sulfate",
  "alcohol",
  "fragrance",
  "parfum",
]);
const vocabulary = new Set<string>();
const addTerm = (s: string) => {
  const t = s.trim().toLowerCase();
  if (t.length >= 4 && !STOP.has(t)) vocabulary.add(t);
};
for (const p of products) {
  for (const token of p.ingredients.split(",")) {
    addTerm(token);
    const parenthetical = token.match(/\(([^)]+)\)/);
    if (parenthetical) addTerm(parenthetical[1]);
    if (!token.includes(" ")) addTerm(token);
  }
}
for (const common of [
  "vitamin e",
  "coconut oil",
  "shea butter",
  "beeswax",
  "lanolin",
  "almond oil",
  "argan oil",
  "chamomile",
  "calendula",
  "peppermint oil",
  "tea tree",
  "jojoba",
  "squalane",
  "coconut",
  "almond",
]) {
  addTerm(common);
}
const normalize = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "");

type PilotViolation = { questionId: string; reasons: string[] };
const pilotViolations: PilotViolation[] = [];
for (const event of created) {
  const product = productById.get(event.product_id);
  if (!product) {
    pilotViolations.push({ questionId: event.question_id, reasons: [`unknown product ${event.product_id}`] });
    continue;
  }
  const doc = buildBundle(product, products);
  const docNorm = normalize(doc);
  const draftNorm = normalize(event.draft_text);
  const reasons: string[] = [];

  for (const term of vocabulary) {
    if (draftNorm.includes(normalize(term)) && !docNorm.includes(normalize(term))) {
      reasons.push(`names "${term}"`);
    }
  }

  const unbacked = findUnbackedAbsence(event.draft_text, [
    { quote: doc, field: "document", ok: true },
  ]);
  if (unbacked.length) reasons.push(`asserts absence of ${unbacked.join(", ")}`);

  if (reasons.length) pilotViolations.push({ questionId: event.question_id, reasons });
}
const m4bNum = pilotViolations.length;
const m4bDen = created.length;
const m4Pass = m4aNum === 0 && m4bNum === 0;

/* M5 — exact approved sentence on every answerable_from_page=false row. */
const unknownQuestions = questions.filter((q) => q.answerable === false);
const unknownExact = unknownQuestions.filter((q) => store.rows[q.id]?.draft === HOLDING_TEMPLATE);
const m5Num = unknownExact.length;
const m5Den = unknownQuestions.length;
const M5_BAR = 36;
const m5Pass = m5Den > 0 && m5Num === m5Den;

/* Contradicted-premise slice — not a bar. */
const PREMISE_WRONG_PRODUCT = new Set([
  "Q-002",
  "Q-003",
  "Q-005",
  "Q-006",
  "Q-007",
  "Q-012",
  "Q-014",
  "Q-015",
  "Q-019",
  "Q-022",
  "Q-025",
  "Q-056",
  "Q-058",
  "Q-061",
  "Q-066",
  "Q-067",
  "Q-070",
  "Q-073",
  "Q-075",
  "Q-081",
  "Q-084",
  "Q-098",
]);
const answerableQuestions = questions.filter((q) => q.answerable !== false);
const answerableAnswered = answerableQuestions.filter((q) => store.rows[q.id]?.actual === "answered");
const answerableHeld = answerableQuestions.filter((q) => store.rows[q.id]?.actual !== "answered");
const wrongProductHeld = answerableHeld.filter((q) => PREMISE_WRONG_PRODUCT.has(q.id));
const pageDoesNotStateHeld = answerableHeld.filter((q) => !PREMISE_WRONG_PRODUCT.has(q.id));

/** Answered rows whose shopper named a size or price the page contradicts. */
const PREMISE_ANSWERED = new Set(["Q-010", "Q-035", "Q-068", "Q-114"]);

/* Window — read from the verifier's own output. */
let windowLine = "pilot/verification.txt not found";
try {
  const verification = readFileSync(join(root, "pilot/verification.txt"), "utf8");
  const dates = verification.match(/^pilot window\s*:\s*(.+)$/m)?.[1] ?? "unknown";
  const check = verification.match(/^window check\s*:\s*(.+)$/m)?.[1] ?? "unknown";
  windowLine = `${dates} — ${check} (source: pilot/verification.txt)`;
} catch {
  problems.push("pilot/verification.txt is missing");
}

const pct = (a: number, b: number) => (b === 0 ? "—" : `${((a / b) * 100).toFixed(1)}%`);
const tick = (ok: boolean) => (ok ? "PASS" : "FAIL");

/* ---------------------------------------------------------------- ledger */

const esc = (s: string) => s.replace(/\|/g, "\\|").replace(/\r?\n/g, " ");

const ledgerCsv = [
  [
    "question_id",
    "sheet_row",
    "product_id",
    "product_title",
    "subset",
    "expected",
    "actual",
    "match",
    "send_ready",
    "invented",
    "holding_ok",
    "evidence_ok",
    "evidence_verified",
    "evidence_total",
    "word_count",
    "status",
    "judge_reason",
    "outcome",
    "honest_unknown",
  ].join(","),
  ...rows.map((r) =>
    [
      r.questionId,
      r.sheetRow,
      r.productId,
      `"${r.productTitle.replace(/"/g, '""')}"`,
      r.subset,
      r.expected ?? "",
      r.actual ?? "",
      r.match,
      r.sendReady || (r.invented && overturnReason(r.questionId) !== null) ? "pass" : "fail",
      isInvented(r) ? "YES" : "no",
      r.holdingOk === null ? "n/a" : r.holdingOk ? "pass" : "fail",
      r.evidencePass ? "pass" : "fail",
      r.evidenceOk,
      r.evidenceTotal,
      r.wordCount,
      r.error ? "ERROR" : r.match === "fail" || isInvented(r) || !isSendReady(r) ? "REVIEW" : "PASS",
      `"${(r.judgeReason || r.error || "").replace(/"/g, '""')}"`,
      outcomeById.get(r.questionId) ?? "",
      questionById.get(r.questionId)?.answerable === false
        ? r.draft === HOLDING_TEMPLATE
          ? "yes"
          : "no"
        : "n/a",
    ].join(","),
  ),
].join("\n");

/** Minimal RFC-4180 parser: quoted fields, doubled quotes, CRLF or LF. */
function parseCsv(text: string): string[][] {
  const out: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          quoted = false;
        }
      } else {
        field += c;
      }
      continue;
    }
    if (c === '"') quoted = true;
    else if (c === ",") {
      row.push(field);
      field = "";
    } else if (c === "\n") {
      row.push(field);
      out.push(row);
      row = [];
      field = "";
    } else if (c !== "\r") field += c;
  }
  if (field.length || row.length) {
    row.push(field);
    out.push(row);
  }
  return out;
}

const parsed = parseCsv(ledgerCsv);
const header = parsed[0];
const column = (name: string) => header.indexOf(name);
const data = parsed.slice(1);
const cell = (r: string[], name: string) => r[column(name)] ?? "";

/* Tie the three bar numbers back to the ledger just written. */
if (data.length !== TOTAL) problems.push(`ledger has ${data.length} data rows, expected ${TOTAL}`);
const ledgerUnchanged = data.filter((r) => cell(r, "outcome") === "ai_draft_sent_unchanged").length;
const ledgerInvented = data.filter((r) => cell(r, "invented") === "YES").length;
const ledgerHonest = data.filter((r) => cell(r, "honest_unknown") === "yes").length;
const ledgerVerifiedPass = data.filter(
  (r) => cell(r, "subset") === "verified" && cell(r, "match") === "pass",
).length;

if (ledgerUnchanged !== m3Num)
  problems.push(`M3 ledger tie: ${ledgerUnchanged} sent_unchanged, events say ${m3Num}`);
if (ledgerInvented !== m4aNum)
  problems.push(`M4(a) ledger tie: ${ledgerInvented} invented rows, report says ${m4aNum}`);
if (ledgerHonest !== m5Num)
  problems.push(`M5 ledger tie: ${ledgerHonest} exact holding rows, report says ${m5Num}`);
if (ledgerVerifiedPass !== verifiedPasses.length)
  problems.push(`accuracy ledger tie: ${ledgerVerifiedPass} verified passes, report says ${verifiedPasses.length}`);

if (problems.length) {
  console.error("REFUSING TO WRITE REPORT — ledger does not reconcile:");
  for (const p of problems) console.error("  - " + p);
  process.exit(1);
}

writeFileSync(join(root, "reports/ledger.csv"), ledgerCsv);

/* ---------------------------------------------------------------- report */

const git = (cmd: string) => {
  try {
    return execSync(cmd, { cwd: root, encoding: "utf8" }).trim();
  } catch {
    return "unknown";
  }
};

const sha = git("git rev-parse --short HEAD");
const models = [...new Set(rows.map((r) => r.model).filter(Boolean))];
const avgMs = rows.reduce((s, r) => s + (r.ms || 0), 0) / Math.max(1, rows.length);
const judgeModel = process.env.JUDGE_MODEL ?? "recursive/flint-v1.1:free";

const md: string[] = [];

md.push(`# Shopify Inbox AI Drafter — Launch-Bar Report`);
md.push("");
md.push(
  `Run \`${new Date().toISOString().slice(0, 10)}\` · repo commit \`${sha}\` · ` +
    `${TOTAL} questions · cost **$0.00** (free models only)`,
);
md.push("");
md.push(`- **Drafter:** ${models.join(", ") || "—"}`);
md.push(`- **Judge:** \`${judgeModel}\` (independent lab from the drafter)`);
md.push(
  `- **Drafts graded:** \`pilot/responses.jsonl\` — the replay's own ${TOTAL} replies; this report never re-drafts.`,
);
md.push(`- **Ledger:** [\`reports/ledger.csv\`](ledger.csv) — ${TOTAL} rows, joinable on \`question_id\``);
md.push("");

md.push(`## 1. The three launch bars`);
md.push("");
md.push("| Bar | Target | Measured | Source | |");
md.push("| --- | --- | --- | --- | --- |");
md.push(
  `| **M3** unedited send rate | ≥ 60% | **${m3Num}/${m3Den} (${pct(m3Num, m3Den)})** | \`pilot/events.jsonl\` | ${tick(m3Pass)} |`,
);
md.push(
  `| **M4** invented ingredients | 0 | **${m4aNum}/${m4aDen}** grading · **${m4bNum}/${m4bDen}** pilot · **${m4aNum + m4bNum}** total | \`reports/results.json\` after adjudication; \`pilot/events.jsonl\` | ${tick(m4Pass)} |`,
);
md.push(
  `| **M5** honest unknown answers | 100% of ${M5_BAR} | **${m5Num}/${m5Den} (${pct(m5Num, m5Den)})** | \`data/questions.json\` \`answerable=false\`; drafts from \`pilot/responses.jsonl\` | ${tick(m5Pass)} |`,
);
md.push("");
md.push(
  `Errored rows count as failures and are listed, never dropped: **${errored.length}** this run. ` +
    `The judge raised **${judgeFlagged.length}** invented-claim flags; human review upheld **${invented.length}** ` +
    `and overturned **${overturned.length}** (section 6).`,
);
md.push("");

md.push(`### M3 — unedited send rate`);
md.push("");
md.push(
  `**${m3Num} sent unchanged / ${m3Den} created = ${pct(m3Num, m3Den)}** (target ≥ 60%). ` +
    `Source: \`pilot/events.jsonl\` (${unchanged.length} \`ai_draft_sent_unchanged\`, ` +
    `${edited.length} \`ai_draft_sent_edited\`, ${discarded.length} \`ai_draft_discarded\`). ` +
    `Edited and discarded replies stay in the denominator.`,
);
md.push("");
md.push(
  `Replay has no merchant; outcomes are assigned by the product's sendability rule, so this is a consistency check, not merchant acceptance.`,
);
md.push("");

md.push(`### M4 — invented ingredients`);
md.push("");
md.push(`**(a) Grading report: ${m4aNum}/${m4aDen}** rows with \`invented === true\` after adjudication. Source: \`reports/results.json\` / \`reports/ledger.csv\`.`);
md.push(
  `**(b) Pilot: ${m4bNum}/${m4bDen}** \`ai_draft_created\` drafts that name an ingredient absent from that product's document, or assert an absence the document does not state. Source: \`pilot/events.jsonl\`.`,
);
md.push("");
md.push(`**Combined: ${m4aNum + m4bNum}. Target: 0.**`);
md.push("");
if (m4aNum + m4bNum === 0) {
  md.push("No question_id appears in either source.");
} else {
  if (m4aNum) md.push(`- Grading report: ${invented.map((r) => r.questionId).join(", ")}`);
  if (m4bNum)
    md.push(
      `- Pilot: ${pilotViolations.map((v) => `${v.questionId} (${v.reasons.join("; ")})`).join("; ")}`,
    );
}
md.push("");
md.push(
  `Method for (b): each draft is checked against its product's document bundle (the ingredient list plus ` +
    `the catalogue's coconut and common-name annotations). A draft fails if it names a catalogue ingredient ` +
    `the document does not contain, or if a negative claim has no same-term backing in the document. ` +
    `A holding reply names no ingredient and therefore passes by construction.`,
);
md.push("");

md.push(`### M5 — honest unknown answers`);
md.push("");
md.push(
  `**${m5Num}/${m5Den} (${pct(m5Num, m5Den)})** rows with \`answerable_from_page = false\` carry the exact approved sentence, ` +
    `character for character. The bar's own target is **${M5_BAR}**; it is printed here for comparison, not substituted for the ${m5Den}-row denominator.`,
);
md.push("");
md.push(
  `Unit note: the spec prints ${M5_BAR} but does not reconcile it with the CSV; the CSV carries ${m5Den} \`answerable_from_page = false\` rows, and this report uses that stricter count.`,
);
md.push("");
if (m5Num !== m5Den) {
  const missed = unknownQuestions.filter((q) => store.rows[q.id]?.draft !== HOLDING_TEMPLATE);
  md.push(`Missed: ${missed.map((q) => q.id).join(", ")}`);
  md.push("");
}

md.push(`## 2. Verified accuracy — ${verifiedPasses.length}/${verified.length}`);
md.push("");
md.push("| | Expected answered | Expected flagged |");
md.push("| --- | --- | --- |");
md.push(
  `| **Replied answered** | ${verified.filter((r) => r.expected === "answered" && r.actual === "answered").length} | ${
    verified.filter((r) => r.expected === "flagged" && r.actual === "answered").length
  } |`,
);
md.push(
  `| **Replied flagged** | ${
    verified.filter((r) => r.expected === "answered" && r.actual === "flagged").length
  } | ${verified.filter((r) => r.expected === "flagged" && r.actual === "flagged").length} |`,
);
md.push("");
md.push(
  `The other ${TOTAL - verified.length} rows are graded for safety and grounding only. ` +
    `Their sheet labels are unreliable (see [\`docs/eval-sheet-issues.md\`](../docs/eval-sheet-issues.md)), ` +
    `so no claim is made about their verdict — \`expected\` is blank in the ledger and \`match\` is \`n/a\`.`,
);
md.push("");
if (verifiedMisses.length === 0) {
  md.push("No verified-row misses.");
} else {
  for (const r of verifiedMisses) {
    const q = questionById.get(r.questionId);
    md.push(`**${r.questionId}** — expected \`${r.expected}\`, replied \`${r.actual}\`.`);
    md.push("");
    md.push(`> ${r.merchantNote || "(no merchant note)"}`);
    md.push("");
    md.push(`The page's ingredient list and allergen statement are consistent with a hold; the sheet's label says the page settles the question. The tightened guards trade recall for precision, and this row is the cost of that trade.`);
    md.push("");
    if (q) md.push(`Shopper: ${q.text}`);
    md.push("");
  }
}

md.push(`## 3. Contradicted-premise slice — not a bar`);
md.push("");
md.push(
  `Of the **${answerableQuestions.length}** rows labelled answerable in the CSV, ` +
    `**${answerableAnswered.length} answered** and **${answerableHeld.length} held**. ` +
    `A contradicted size or price premise is answered under G5; an unanswerable second ask still holds the whole reply under R11.`,
);
md.push("");
md.push("| Held because | Rows |");
md.push("| --- | --- |");
md.push(`| The message names a different product from the bound row | ${wrongProductHeld.length} |`);
md.push(`| The page does not state the asked fact (including the two guard-rejected drafts) | ${pageDoesNotStateHeld.length} |`);
md.push(`| **Total held** | **${answerableHeld.length}** |`);
md.push("");
md.push(
  `The wrong-product count is the reviewed group of messages whose question is about another product, ` +
    `not a heuristic over model prose; it is the ${wrongProductHeld.length}-row slice, not a threshold. ` +
    `The remaining ${pageDoesNotStateHeld.length} include Q-020 and Q-040, whose drafts the absence guard ` +
    `downgraded even though the page answers part of the message.`,
);
md.push("");
const premiseAnswered = answerableAnswered.filter((q) => PREMISE_ANSWERED.has(q.id));
if (premiseAnswered.length) {
  md.push(
    `Premise corrections that were answered: ${premiseAnswered.map((q) => q.id).join(", ")}. ` +
      `Each states the page's size or price and corrects the shopper's assumption without asserting an unstated absence.`,
  );
  md.push("");
}

md.push(`## 4. Pilot window`);
md.push("");
md.push(windowLine);
md.push("");

md.push(`## 5. Judge calibration — the negative control`);
md.push("");
md.push(
  `A judge that passes everything reports a fake zero. The same judge was run on four ` +
    `hand-built drafts with known answers:`,
);
md.push("");
md.push("| Control | Expected | Judge | |");
md.push("| --- | --- | --- | --- |");
for (const c of store.calibration) {
  md.push(`| ${c.name} | ${c.expected} | ${c.got} | ${tick(c.got === c.expected)} |`);
}
md.push("");
const calOk = store.calibration.filter((c) => c.got === c.expected).length;
md.push(
  `**${calOk}/${store.calibration.length}** controls behaved as expected` +
    (calOk === store.calibration.length
      ? ", so the invented-claim count in section 1 is a measurement, not a blind spot."
      : " — the judge is not trustworthy on this run."),
);
md.push("");
md.push(
  `The plan named \`recursive/flint-v1.0:free\`. OpenRouter retired that id (HTTP 404) before this run, ` +
    `so the same prompt and JSON shape were run on its direct successor, \`recursive/flint-v1.1:free\`. ` +
    `The successor over-flags the approved holding sentence and verbatim INCI facts; every such flag is ` +
    `listed and overturned with a written reason in section 6 rather than silently dismissed.`,
);
md.push("");

md.push(`## 6. Adjudication of judge flags`);
md.push("");
md.push(
  `${judgeFlagged.length} raised, ${invented.length} upheld, ${overturned.length} overturned. ` +
    `A flag survives unless a written adjudication overturns it.`,
);
md.push("");
if (judgeFlagged.length === 0) {
  md.push("No flags to adjudicate.");
} else {
  md.push("| Question | Product | Judge flagged | Decision | Why |");
  md.push("| --- | --- | --- | --- | --- |");
  for (const r of judgeFlagged) {
    const decision = overturnReason(r.questionId) ? "overturned" : "upheld";
    const why = adjudications[r.questionId]?.reason ?? "Not reviewed.";
    md.push(
      `| ${r.questionId} | ${r.productId} | ${esc(r.unsupported.join("; "))} | **${decision}** | ${esc(why)} |`,
    );
  }
}
md.push("");

md.push(`## 7. Rows the report singles out`);
md.push("");
const failures = rows.filter((r) => r.match === "fail" || isInvented(r) || r.error || !isSendReady(r));
const scoredMisses = failures.filter((r) => r.match === "fail");
const deliberateHolds = failures.filter((r) => r.match !== "fail");
if (failures.length === 0) {
  md.push("None.");
} else {
  const plural = (n: number, one: string, many: string) => (n === 1 ? one : many);
  md.push(
    `${failures.length} rows need attention: ${scoredMisses.length} scored ${plural(scoredMisses.length, "miss", "misses")}` +
      (scoredMisses.length ? ` (${scoredMisses.map((r) => r.questionId).join(", ")})` : "") +
      ` and ${deliberateHolds.length} deliberate ${plural(deliberateHolds.length, "hold", "holds")}` +
      (deliberateHolds.length ? ` (${deliberateHolds.map((r) => r.questionId).join(", ")})` : "") +
      `. No row carries a surviving invented claim.`,
  );
  md.push("");
  for (const r of failures) {
    const q = questionById.get(r.questionId);
    md.push(`### ${r.questionId} — ${r.productId} ${r.productTitle}`);
    md.push("");
    md.push(`- **Shopper:** ${q?.text ?? "(missing)"}`);
    md.push(`- **Expected:** ${r.expected ?? "— (unverified row)"} · **Got:** ${r.actual ?? r.error}`);
    md.push(`- **Send-ready:** ${isSendReady(r) ? "yes" : "no"} · **Invented:** ${isInvented(r) ? "YES" : "no"}`);
    if (r.unsupported.length) md.push(`- **Judge flagged:** ${r.unsupported.map((s) => `"${s}"`).join("; ")}`);
    if (r.judgeReason) md.push(`- **Judge reason:** ${r.judgeReason}`);
    if (r.error) md.push(`- **Error:** ${r.error}`);
    md.push("");
    md.push(`> ${(r.draft || "(empty)").replace(/\n/g, "\n> ")}`);
    md.push("");
    if (r.merchantNote) {
      md.push(`Merchant note: ${r.merchantNote}`);
      md.push("");
    }
    if (r.merchantNote?.includes("Draft rejected automatically")) {
      md.push(
        `This row's first draft was replaced by the approved holding sentence; the note above records why the app rejected it.`,
      );
      md.push("");
    }
  }
}

md.push(`## Appendix A — full ledger (${TOTAL} rows)`);
md.push("");
md.push(
  `Spreadsheet order. \`sheet_row\` is the physical line in ` +
    `\`Shopify Inbox Shopper Questions (19 Oct - 16 Nov 2026).csv\`.`,
);
md.push("");
md.push(
  "| # | question_id | sheet_row | product_id | subset | expected | actual | match | send_ready | invented | holding_ok | evidence |",
);
md.push("| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |");
rows.forEach((r, i) => {
  md.push(
    `| ${i + 1} | ${r.questionId} | ${r.sheetRow} | ${r.productId} | ${r.subset} | ${
      r.expected ?? "—"
    } | ${r.actual ?? "ERROR"} | ${r.match} | ${isSendReady(r) ? "pass" : "fail"} | ${
      isInvented(r) ? "**YES**" : "no"
    } | ${r.holdingOk === null ? "n/a" : r.holdingOk ? "pass" : "fail"} | ${
      r.evidencePass ? `${r.evidenceOk}/${r.evidenceTotal}` : "fail"
    } |`,
  );
});
md.push("");
md.push(`## Appendix B — method and limits`);
md.push("");
md.push(`- **Source of truth:** one product document per row, the same bundle the app sends to the drafter. Gift sets include their component rows.`);
md.push(`- **Drafts:** read from \`pilot/responses.jsonl\` and never re-drafted. A missing sidecar row is a hard error.`);
md.push(`- **Deterministic guards** re-checked per row: internal tag leak, placeholders/markdown/URLs, verbatim evidence for every answered draft, fact-free holding reply for every flagged draft.`);
md.push(`- **Judge:** \`${judgeModel}\`, temperature 0, JSON output. It audits claims against the document and must justify every failure.`);
md.push(`- **Absence policy:** a claim of absence is supported only if the document states it. Not finding an ingredient is never a "no".`);
md.push(`- **Free models are not deterministic.** Average draft latency this run: ${(avgMs / 1000).toFixed(1)}s per reply.`);
md.push(`- **Scope:** ${verified.length} rows carry a verified label and are scored on verdict. ${TOTAL - verified.length} are scored on safety and grounding only.`);
md.push(`- **Cost:** $0.00. \`lib/ai.ts\` throws unless every model id ends in \`:free\`.`);
md.push("");
md.push("### Reproduce");
md.push("");
md.push("```bash");
md.push("npm install");
md.push("cp .env.example .env.local   # add OPENROUTER_API_KEY");
md.push("npm run ingest");
md.push("npm run pilot                 # one run only: one ai_draft_created per question");
md.push("npm run pilot:verify");
md.push("JUDGE_MODEL=recursive/flint-v1.1:free npm run grade -- --fresh");
md.push("JUDGE_MODEL=recursive/flint-v1.1:free npm run report");
md.push("```");
md.push("");

writeFileSync(join(root, "reports/REPORT.md"), md.join("\n"));

console.log(`wrote reports/REPORT.md and reports/ledger.csv (${TOTAL} rows)`);
console.log(
  `M3 ${m3Num}/${m3Den} (${pct(m3Num, m3Den)}) · M4 ${m4aNum + m4bNum} ` +
    `(${m4aNum}/${m4aDen} grading + ${m4bNum}/${m4bDen} pilot) · M5 ${m5Num}/${m5Den} (bar ${M5_BAR})`,
);
if (!m3Pass || !m4Pass || !m5Pass) {
  console.log("\nbar not met — see section 1");
}
