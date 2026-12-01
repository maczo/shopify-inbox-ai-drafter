# Shopify Inbox AI Drafter — Product Specification v1.0

**Status:** approved 1 December 2026.
**Supersedes:** every earlier description of the product, including `README.md`, `SHIP-OR-STOP.md` and the deck.
**Rule:** where this document and any earlier artifact disagree, this document wins.

---

## 1. The product in one page

A **demo merchant inbox** for a dev store. Shopper messages are already in it. Open one, and the drafter has put a reply in the reply box, written only from that product's page. The merchant proofreads. They press **Send**, or they edit first, or they discard it.

If the page cannot answer the message, the reply box contains the approved holding sentence, word for word, and a note tells the merchant what the page does not cover. The merchant still presses Send.

Nothing is stated that the page does not say. The drafter never sends on its own.

```
 message list ──► open message ──► draft in reply box ──┬─► Send unchanged ──► ai_draft_sent_unchanged
   (120 + 20)         │                                  ├─► Edit + Send   ──► ai_draft_sent_edited
                product_id from CSV                       └─► Discard       ──► ai_draft_discarded
                      │
                      ▼
             one product page + gift-set components
```

That is the whole product.

---

## 2. Sources of truth

Only these decide anything. Where they conflict, the later, more specific document wins.

| # | Source | What it settles |
|---|---|---|
| S1 | Original product statement | Purpose, the send button, the merchant flag, one document only |
| S2 | Eric's rule sentence | Answer from the page, or inform the shopper the merchant will check |
| S3 | Tracking plan v1.0 | The switch, four event names, exact properties, pilot window |
| S4 | Launch bars | Three thresholds, denominators, decision rule, memo deadline |
| S5 | Stage 3–6 briefs | Deliverables and formats |

**S1, verbatim:** "For each shopper question, the drafter has to return has to be one clean response containing a draft of a response to the question based on the details of the document and that all the merchant has to do is proofread before hitting the send button." … "If it encounters a question that is not within the scope of the document, it should call the attention of the merchant that the scope of the question is outside the contents of the provided documents."

**S2, verbatim:** "For each shopper question, return a reply containing the answer sourced from the product's page, or inform the shopper that the merchant will check and respond when the answer is not available on the page."

---

## 3. Scope

**In:** demo inbox · one reply per message · page-grounded drafting · absence flagging · Send / Edit / Discard · server-side flag gate · four PostHog events · 120-row pilot · three bars · memo · live page · deck.

**Out:** real Shopify integration, live shopper channel, auto-send, follow-up queue or SLA, partial answers, product picker, product auto-detection, Regenerate, evidence panel, auth, database, thread history, multiple languages, attachments.

Each of those is out because no source requires it.

---

## 4. Requirements

### A. The surface

| ID | Requirement | Source |
|---|---|---|
| R1 | The inbox lists shopper messages seeded from the CSVs. Each message carries `question_id`, `product_id`, `chat_received_at`, `shopper_first_name`, `question_text`. | S1, data |
| R2 | Opening a message binds it to **its `product_id`**. No picker, no detection. | data |
| R3 | The reply box is pre-filled with one draft reply. | S1 |
| R4 | The merchant can **Send unchanged**, **Edit then Send**, or **Discard**. | S1, S3 |
| R5 | There is no Regenerate. A second draft would be a second `ai_draft_created` for one question, which breaks the completeness rule. | S3 |
| R6 | When the page cannot answer, the reply box contains the approved sentence and a merchant-facing note names what is missing. The note never enters the reply box. | S1, S2, S4 |
| R7 | The page is live at the submitted URL and is gated by the PostHog flag. Off, missing key, or PostHog unreachable → no draft, no event. | S3, S5 |

### B. Drafting

| ID | Requirement | Source |
|---|---|---|
| R8 | The only facts available are the product row plus, for gift sets, its component rows. No catalogue facts, no policies, no world knowledge. | S1 |
| R9 | The reply is one clean, send-ready message. No markdown, no placeholders, no "As an AI", no mention of the document. | S1 |
| R10 | The reply answers only what the page states. It never turns a missing field into a negative answer. | S1, S4 |
| R11 | If any part of the message cannot be answered, the whole reply is the approved sentence and nothing else. Answerable parts go in the merchant note. | S4 ("adds to that wording is a fail") + Stage 1 decision |
| R12 | Coconut-derived INCI names count as coconut and the reply names the derivative. Common names map to INCI only through the curated table. | Stage 1 decision, S4 |

### C. The guarantee

| ID | Requirement | Enforcement |
|---|---|---|
| G1 | Every factual claim must be backed by a quote copied from the document. | Model returns `evidence[]` |
| G2 | An `answered` draft is released **only if every quote in `evidence[]` verifies** as a substring after whitespace/case normalisation. One bad quote downgrades the whole reply to a flag. | `lib/evidence.ts`, `lib/drafter.ts` — changed from `some` to `every` |
| G3 | If the draft asserts the absence of a term, at least one verified quote must contain **that same term** in a negative construction. "Fragrance-free" no longer licenses "no essential oils". | `lib/claims.ts` — rebuilt |
| G4 | Any flagged reply is exactly: "Thanks for asking. I don't want to guess on this, so I'll check with the shop and get back to you." | `lib/holding.ts` — already correct |
| G5 | A contradicted premise is answered, not flagged ("you asked about 30 ml; it's 50 g"). | Prompt rule, retained |
| G6 | Document annotations never reach the shopper or the note. | `lib/annotations.ts` — already correct |

### D. Measurement

| ID | Requirement | Source |
|---|---|---|
| M1 | Exactly four events, exact names and properties: `ai_draft_created`, `ai_draft_sent_unchanged`, `ai_draft_sent_edited`, `ai_draft_discarded`, plus `question_id`, `product_id`, `timestamp`, `draft_text`, `sent_text`, `model_id`, `$feature/inbox-ai-reply-drafter`. | S3 |
| M2 | Events are captured from real inbox actions. One `ai_draft_created` per question. Outcomes sum to the created count. Same `draft_text` on created and outcome. | S3 |
| M3 | `unedited_send_rate = sent_unchanged / created`, ≥ 60%; edited and discarded stay in the denominator. | S4 |
| M4 | `invented_ingredients` = 0, counted across **both** the grading report and the pilot. | S4 |
| M5 | `honest_unknown_answers` = exact sentence on every `answerable_from_page = false` row. Reported over the **43** rows in the CSV; the bar's **36** is stated alongside. | S4 + disclosure |
| M6 | Every bar number carries numerator, denominator and source. No number without all three. | S4 standing questions |

### E. Deliverables and constraints

R13 live page at the existing URL · R14 README with live link, memo, flagged screenshot, key prompt excerpt, one change · R15 `SHIP-OR-STOP.md`, one page, in the repo, three numbers + sources + one call + one change · R16 deck with story, tools, build, results, call, 2–3 insights · R17 public repo `shopify-inbox-ai-drafter`, commit links · R18 free models only, `$0`.

---

## 5. Behaviour, precisely

**Opening a message.** The drafter runs once. On success it captures `ai_draft_created` with `sent_text: null` and places the reply in the box. If the flag is off, or every model fails, nothing is drafted and no event fires.

**Send unchanged.** Enabled only when the box text is byte-identical to `draft_text`. Captures `ai_draft_sent_unchanged` with `sent_text = draft_text`.

**Edit then Send.** Any character difference. Captures `ai_draft_sent_edited` with `sent_text` = the edited text.

**Discard.** Captures `ai_draft_discarded`, `sent_text: null`, and clears the draft. No send event.

**Flagged messages.** Reply box holds exactly the approved sentence. Note lists what the page does not cover and which parts were answerable. Send behaves exactly as above.

**The switch.** Checked server-side on the draft request **and** on each action; if off, `503`, no state change, no event, and the event property is never written.

---

## 6. Acceptance tests

| # | Test | Proves |
|---|---|---|
| T1 | Open Q-004 → reply box filled; one `ai_draft_created` with `product_id = DSP-001` and `sent_text = null` | R1, R2, M1, M2 |
| T2 | Send Q-004 unchanged → one `ai_draft_sent_unchanged`, `sent_text === draft_text` | R4, M1 |
| T3 | Change one character and send → `ai_draft_sent_edited`, texts differ | R4, M1 |
| T4 | Discard → `ai_draft_discarded`, no send event, draft cleared | R4, M1 |
| T5 | Draft with a non-pilot store → `503`, no draft, no event | R7 |
| T6 | Q-123 (nut-free, held-out) → `flagged`, draft === approved sentence, note mentions nut-free not stated | R6, G4 |
| T7 | Q-092 → either flagged with the sentence, or answered with no unsupported absence | G3 |
| T8 | Q-108 → same | G3 |
| T9 | Answered draft with one unverifiable quote in two → downgraded | G2 |
| T10 | "It's 50 g, not 30 ml" is not treated as an absence claim | G5 |
| T11 | "Fragrance-free" is accepted when the page says "Fragrance-free" | G3 |
| T12 | Multi-ask message, one gap → draft === sentence; note lists the answerable parts | R11 |
| T13 | 120-row replay: 120 created, one per question, outcomes sum to 120, schema valid | M2 |
| T14 | Bars recomputed: 60% / 0 / 100% over 43, with the 36 disclosure printed | M3–M5 |
| T15 | Every event carries the flag property `true` | M1 |
| T16 | No reply contains a document tag, placeholder, "As an AI", or a price absent from the page | G6, R9 |
| T17 | Product binding: every message resolves to the `product_id` in its CSV row | R2 |
| T18 | No Regenerate control exists in the inbox | R5 |

---

## 7. Assumptions register

| # | Assumption | Why | If wrong |
|---|---|---|---|
| A1 | The inbox is a demo seeded from the CSVs | Owner confirmation | Real Shopify integration — a different project |
| A2 | Send marks the message sent in the demo and captures the event; no external delivery | No channel in any source | Would need a delivery integration |
| A3 | Product binding comes from `product_id` in the CSV | The data carries it on every row | Would need detection |
| A4 | The inbox lists the 120 pilot messages and the 20 held-out, tagged | Both must be demonstrable | Held-out loaded only for the check |
| A5 | The 43 CSV rows are used for the honest-unknown denominator, the bar's 36 disclosed | S4 says 36; the file has 43; 43 is stricter | If the count is fixed, recompute |
| A6 | Replay outcomes are assigned by the product's own sendability rule and disclosed | A replay has no merchant | Needs human sends for 120 |
| A7 | The re-run will fall outside the stated pilot window (27 Nov – 2 Dec) and is disclosed | The rebuild cannot finish inside it | Window may be waived or re-dated |
| A8 | Free models only, `$0` | Owner instruction | — |

---

## 8. Keep / rebuild / delete

**Keep unchanged:** `scripts/ingest.ts` (add held-out parsing) · `data/products.json`, `questions.json` · `lib/ingredients.ts`, `lib/coconut.ts`, `lib/docs.ts`, `lib/schema.ts`, `lib/flags.ts`, `lib/ai.ts`, `lib/annotations.ts`, `lib/types.ts` · `scripts/replay-pilot.ts`, `verify-pilot.ts`, `grade.ts`, `report.ts`, `make-promptfoo.ts`.

**Rebuild:** `lib/claims.ts` — same-term absence check · `lib/evidence.ts` + `lib/drafter.ts` — `every` quote rule · `app/page.tsx` — becomes the inbox · `components/DraftCard.tsx` → reply box with Send/Edit/Discard, no Copy/Regenerate.

**Delete:** `components/Workspace.tsx` · `components/ProductPicker.tsx` · `lib/match.ts` · `app/api/detect/route.ts` · the current README claims, the report's fallback PASS line, and the memo's prediction — rewritten from new measurements.

**Edit, narrowly:** `lib/synonyms.ts` — remove `Allantoin → comfrey` and `Bisabolol → chamomile`; they assert botanical sources the label does not state.

---

## 9. What we will not build

No auto-send. No partial answers. No follow-up queue. No picker. No detection. No regenerate. No evidence panel. No persistence. No auth. No real Shopify integration. No market sizing or competitor slides.

---

## 10. Two consequences

**The numbers will change, and the decision follows them.** The guard fix converts the two failing rows into flagged replies with the approved sentence. That should make bar 2 zero and bar 3 pass — but only a re-run can say so. If the bars pass, the memo says **SHIP**; if they don't, it says **STOP**. The memo and the deck are written **after** the numbers exist.

**Measurement happens after the pilot window closes.** The plan says 27 Nov – 2 Dec. A rebuild cannot be finished and measured inside that window. The re-run is therefore outside it and is disclosed, exactly as the 22 Nov timestamps were.
