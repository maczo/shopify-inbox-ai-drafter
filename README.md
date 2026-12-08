# Shopify Inbox AI Drafter

Drafts one merchant-ready reply to a shopper message, using **only the store
page for the product being asked about** — and flags the message to the merchant
when the page doesn't cover it.

No invented prices, no invented policies, no guesses dressed up as answers.

**Live page:** <https://shopify-inbox-ai-drafter.vercel.app>

## Live check: a question the page can't answer

![The live page flagging Q-123 with a holding reply](docs/live-inbox-flagged-reply.png)

Held-out question **Q-123** (DSP-022, Whipped Shea Body Butter), from the
20-question held-out set:

> Is this nut-free? Buying it for my son who has a peanut allergy

The page lists shea butter and coconut oil, and its allergen statement says
"Contains coconut oil and shea butter." It never says the product is nut-free,
so the drafter flags the message instead of answering it. The reply is the
approved holding sentence, word for word, and the merchant note says what the
page does and does not state.

The screenshot is the live deployment of commit `1a6a1db` on 8 December 2026,
not a mockup. The same deployment returns 200 on `/` and 503 with no draft for
`storeId: "some-other-store"`.

## Ship or stop

The launch decision for the 11 December 2026 review is recorded in
[`SHIP-OR-STOP.md`](SHIP-OR-STOP.md): **SHIP**, with the three launch-bar
numbers, their sources, the price paid in recall, and the one measurement that
is still outstanding — a real merchant pressing Send.

## How the guarantee works

Three layers, in order of severity:

1. **One document in context.** The request loads exactly one product row (plus
   its components, for gift sets). There is no store-wide catalogue in the
   prompt, no policy doc, no model world-knowledge to lean on.
2. **Verbatim evidence.** Every factual claim must come with a quote copied
   character-for-character from the document. The server re-checks **every**
   quote as a substring of the document; one that fails downgrades the whole
   reply to a flag and replaces it with a holding reply — the model cannot
   certify its own grounding.
3. **A holding reply with no facts.** When the page is silent, the shopper gets
   a neutral holding reply and the merchant gets a note explaining exactly what
   is missing. The holding reply is validated in code (no digits, no prices, no
   ingredient names, approved phrasing) and falls back to a fixed template.

### The absence rule

If the shopper asks whether something is present and the page doesn't name it,
the drafter does **not** say no. It flags. A blank field is never a negative
answer.

The backing quote must name the **same term**: "Fragrance-free" licenses
"fragrance-free", never "no essential oils". A contradicted premise is
different: if the shopper asks about "the 30 ml" and the page says 50 g, the
drafter corrects it and answers.

### Coconut

Coconut-derived INCI names count as coconut and are tagged in the document, so
"is there coconut in this?" gets a real answer for products that use
`Caprylic/Capric Triglyceride` or `Coco-Glucoside` without ever naming coconut
oil. The reply names the derivative so the shopper can judge for themselves.

### Common names

Shoppers ask for "vitamin E"; the label says `Tocopherol`. `lib/synonyms.ts` is a
small curated table that tags those links in the document
(`Tocopherol [also known as: vitamin E]`), so the drafter can answer without
reaching for outside knowledge. Only equivalences in the table are used — the
model is told never to supply its own. Every tag is stripped from output before
a shopper sees it.

## The key prompt

The brief that produced this stage, trimmed to the parts that set the rules:

> Deploy the merchant inbox page in this repo to Vercel, then prove it works.
> ...
> Do not put any key in the repo, README, screenshot, commit message or logs.
> ...
> POST /api/draft with storeId "some-other-store" returns 503 and no draft.
> This proves the flag is the switch, not the browser UI.
> ...
> If it answers instead of flagging, stop and report it. Do not swap in a
> different question to make the screenshot look better without saying so.

The rebuilt app keeps that check at `/api/inbox/draft`, the route that now
exists. The brief is quoted as written, not rewritten to match.

**What I changed:** the absence guard now requires a verified quote that names
the same term, every quote in an answered draft must verify, and every flagged
message returns the approved sentence word for word (`lib/claims.ts`,
`lib/evidence.ts`, `lib/drafter.ts`). The measured effect: 0 invented
ingredients across both sources, 43/43 honest holds, and the two rows that
invented on 22 November (Q-092, Q-108) now hold the sentence.

## Quick start

```bash
npm install
cp .env.example .env.local     # then add your OpenRouter key
npm run ingest                 # CSVs -> data/products.json
npm run dev                    # http://localhost:3000
```

The app runs on **free models only**. `lib/ai.ts` throws at startup if any model
in the chain is missing the `:free` suffix, so a typo can never spend credit.

```
DRAFTER_MODEL=nvidia/nemotron-3.5-super-vl:free
FALLBACK_MODELS=baidu/ernie-5.5-flash-preview:free,inclusionai/ling-3.2-flash:free
```

Free endpoints get saturated. The route retries, then falls through to the next
model in the chain.

## Project layout

```
app/
  page.tsx                    demo merchant inbox
  api/inbox/draft/route.ts    the only model endpoint, flag-gated
  api/inbox/action/route.ts   send / edit / discard outcomes
components/
  Inbox.tsx                   list + thread + reply state
  InboxList.tsx               the 140 messages (120 pilot + 20 held out)
  InboxThread.tsx             shopper message, bound product, note
  ReplyBox.tsx                editable reply + Send / Edit / Discard
lib/
  docs.ts                     loads products, builds the closed document bundle
  inbox.ts                    merges pilot + held-out messages, binds the product
  prompt.ts                   system prompt and user prompt
  schema.ts                   Zod contract for structured output
  evidence.ts                 substring verification, every quote
  claims.ts                   same-term absence guard
  holding.ts                  holding-reply validator
  ingredients.ts              catalogue ingredient index + gift-set bundles
  coconut.ts                  coconut-derivative map
  synonyms.ts                 common name -> INCI name table
  annotations.ts              strips internal document tags from output
  sendable.ts                 the one sendability rule
  flags.ts                    PostHog switch, fails closed
  analytics.ts                event build + capture
  ai.ts                       OpenRouter client + :free guard
  drafter.ts                  fallback chain and post-checks
scripts/
  ingest.ts                   CSV -> JSON (Node 24, no deps)
  selftest.ts                 offline guard tests (no model, no cost)
  e2e-inbox.ts                the inbox flow against a running server
  eval.ts                     optional live golden-set check (see Evaluation)
  grade.ts                    grades the replay's own 120 drafts
  report.ts                   renders REPORT.md + ledger.csv, gated
  replay-pilot.ts             replays 120 through the gated inbox endpoints
  verify-pilot.ts             validates the event log against the plan
  make-promptfoo.ts           generates the promptfoo harness from data
promptfoo/
  promptfooconfig.yaml        generated, 120 tests
pilot/
  events.jsonl                the pilot event log
  verification.txt            verifier output
reports/
  REPORT.md                   generated launch-bar report
  ledger.csv                  one row per question, joinable on question_id
data/
  products.json               generated
  questions.json              generated, the 120 pilot rows
  heldout.json                generated, the 20 held-out rows
  golden.json                 33 hand-verified eval rows
docs/
  eval-sheet-issues.md        why the other 87 eval rows are excluded
  storyboard.md               deck outline
```

## Data

Both CSVs are exports from an **Inbox Pilot dev store** and are included as
sample data. `npm run ingest` regenerates every `data/*.json` file from them.

`data/questions.json` holds the 120 pilot rows and `data/heldout.json` the 20
held-out rows. The two stay separate because the replay must see exactly 120;
`lib/inbox.ts` is the only place they are merged for the inbox.

`data/golden.json` is the only trustworthy label set: 33 rows verified against
the product sheet and against this app's absence policy. The other 87 rows in the
question CSV are inconsistent — see
[`docs/eval-sheet-issues.md`](docs/eval-sheet-issues.md).

## Pilot (Phase 3)

The drafter is gated by a PostHog feature flag, scoped to the dev store.

- **Flag:** `inbox-ai-reply-drafter`, group type `store`, group key
  `inbox-ai-dev-store` at 100%, every other store at 0%.
- **Enforced server-side:** `app/api/inbox/draft/route.ts` checks the flag before
  the model call, and the action route checks it again. Off, unreachable or
  missing key means `503`, no draft, no event. Hiding the UI in the browser is
  not the gate.
- **Fail closed:** `lib/flags.ts` treats any non-explicit "enabled" as off, so a
  PostHog outage cannot unlock the drafter.

```bash
npm run build && npm start   # terminal 1
npm run pilot                # terminal 2 — replays all 120, writes pilot/events.jsonl
npm run pilot:verify         # validates the log, refuses to pass on a bad one
```

`pilot/events.jsonl` holds the event log and `pilot/verification.txt` the check
result. The verifier enforces the tracking plan's schema and completeness rule:
120 `ai_draft_created`, one per question, with outcomes summing to the same 120.

**Outcomes are assigned by rule, not observed.** A replay has no merchant
sending anything, so each reply is marked `ai_draft_sent_unchanged` if it passes
the deterministic sendability checks, otherwise `ai_draft_discarded`. The event
schema forbids extra properties, so this is disclosed in the commit message and
here rather than encoded in the payload.

### Environment

| Variable | Purpose |
| --- | --- |
| `POSTHOG_API_KEY` | Project key. Read from the environment, never committed. |
| `POSTHOG_HOST` | `https://us.i.posthog.com` (US Cloud). |
| `OPENROUTER_DRAFTER_MODEL` | Model id recorded on every event. Not hardcoded. |

## Evaluation

```bash
npm run selftest                    # offline: the deterministic guards, no model, no cost
npm run dev                         # terminal 1
npm run eval -- --limit=10          # terminal 2: optional live check
npm run eval -- --limit=10 --resume # continue a rate-limited run
```

`selftest` exercises the layers that actually prevent invented answers — every-
quote evidence verification, the same-term absence guard, the holding-reply
validator and the coconut map — with no network calls. It is the suite that must
pass before any commit: **54 tests, 0 failures**.

`eval` is an optional live check of the 33 verified golden rows. It drafts fresh
replies through the real endpoint, so each row costs a model call and records a
real `ai_draft_created` event. Run it before a pilot, never after one. The
measured launch report does **not** use it: `grade` judges the replay's own
drafts instead.

## Grading report

The launch bars are measured from the replay's **own** 120 drafts. No draft is
generated twice: `pilot/responses.jsonl` holds the 120 replies the pilot
produced, and `grade.ts` reads them back. A question missing from that file is a
hard error, not a re-draft.

```bash
npm run ingest
npm run pilot:verify            # the event log must reconcile first
npm run grade -- --fresh        # judge the stored drafts: 120 judge calls
npm run report                  # renders reports/REPORT.md + ledger.csv
npm run promptfoo:gen           # regenerates the promptfoo harness
```

- `scripts/grade.ts` audits each stored draft with an independent judge
  (`recursive/flint-v1.1:free`, a different lab from the drafter) and re-checks
  every deterministic guard the server applied. It needs an OpenRouter key, not
  a running server, and is resumable because free endpoints return 429 under
  load.
- `scripts/report.ts` renders the report and **refuses to write it** if the
  ledger does not reconcile: 120 rows, 33 verified, and bar counts that tie to
  the ledger.
- `reports/ledger.csv` is one row per question in spreadsheet order, joinable on
  `question_id`, with the physical `sheet_row` so any result traces back to the
  source CSV.
- `promptfoo/promptfooconfig.yaml` is generated from `questions.json` and
  `golden.json` so the harness cannot drift from the data.

The measured result: **120/120** sent unchanged, **0** invented ingredients
across both sources, **43/43** exact honest-unknown replies. The launch bar names
36 unanswerable questions; the CSV carries 43, and 43 is the stricter
denominator. The full argument, including the 9 judge flags that human review
overturned and the single verified miss (Q-032), is in
[`reports/REPORT.md`](reports/REPORT.md).

Rows that error count as failures and stay in the denominator. The 87 rows
without a trustworthy label are graded for safety and grounding only — their
`expected` column is blank rather than given a pass they have not earned.

## Limitations

- English only, one message at a time, no thread history.
- No persistence: state lives in the browser.
- No detection and no product picker. Every message is bound to the product on
  its CSV row, and a message the CSV binds to the wrong product gets a hold
  rather than a guess — 22 of the 61 held slices are exactly that case.
- Gift sets resolve their components at ingest time by matching the component
  names in the `size` column.
