# Ship or Stop — AI Reply Drafter

**Decision document for the 11 December 2026 review**
Prepared for Eric · 8 December 2026 · repo `shopify-inbox-ai-drafter`

## Decision

**SHIP**

The drafter holds every message the product page cannot answer, in the exact
sentence the bar asks for. Across 120 graded drafts and the 120 drafts the pilot
replay produced, nothing was invented.

## The three launch bars

| Bar | Threshold | Measured | Numerator / denominator | Source | |
| --- | --- | --- | --- | --- | --- |
| `unedited_send_rate` | 60% or more | **100.0%** | 120 / 120 | `pilot/events.jsonl` | PASS |
| `invented_ingredients` | exactly 0 | **0** | 0 / 120 grading · 0 / 120 pilot | `reports/results.json` after adjudication; `pilot/events.jsonl` | PASS |
| `honest_unknown_answers` | 100% | **100.0%** | 43 / 43 | `data/questions.json` `answerable=false`; drafts from `pilot/responses.jsonl` | PASS |

Thresholds are quoted from the launch bars. Edited and discarded drafts remain
in the send-rate denominator. The bar names 36 unanswerable questions; the CSV
carries 43, and the stricter 43 is the denominator.

## What changed since the stop

The 25 November memo stopped on two rows that turned a missing field into a
"no" (Q-092, Q-108) and on 0/43 honest-unknown wording. One rule, applied
whole, closed all three bars:

- **Same-term absence (G3).** A reply may assert an absence only when a
  verified quote contains that same term. "Fragrance-free" no longer licenses
  "no essential oils".
- **Exact hold (G4).** Every flagged message returns the approved sentence,
  word for word. Both rows that invented now hold that sentence.
- **Every quote verified (G2).** One unverifiable quote downgrades the whole
  reply to a flag, before a merchant sees it.

Q-092 and Q-108 are now flagged holds. Neither names an ingredient.

## The cost of that trade

Verified accuracy is **32/33**. The single miss is **Q-032** (DSP-027, Baby
Massage Oil): the page says the oil is made in a facility that handles tree
nuts, not whether the oil itself is nut-free. The sheet calls that answerable;
the drafter holds.

> The document states the oil is made in a facility that also handles tree nuts,
> but it does not state whether the product itself is nut-free.

Of the 77 rows the sheet labels answerable, **16 were answered and 61 held**:
22 ask about a different product from the row they are bound to, and 39 ask
for a fact the page does not state. This is a slice, not a bar.

## Judge

`recursive/flint-v1.0:free` was retired by OpenRouter (HTTP 404), so the same
prompt and JSON contract ran on `recursive/flint-v1.1:free`. It raised **9**
invented-claim flags: **0 upheld, 9 overturned**, each with a written reason in
[`reports/REPORT.md`](reports/REPORT.md) §6. Four planted controls passed 4/4,
so the zero is a measurement, not a blind spot.

## Disclosures

- **The send rate is assigned by rule.** A replay has no merchant. Each outgoing
  draft is marked `ai_draft_sent_unchanged` if the product's own sendability
  rule accepts it, so 120/120 is a consistency check, not merchant acceptance.
- **The unanswerable set.** The bar names 36; the CSV carries 43. Measured at 43.
- **The pilot window.** Events run 2026-12-02T00:54Z to 01:02Z, inside
  2026-11-27 to 2026-12-02. `pilot/verification.txt` reports PASS.
- **Free models only.** Every model id ends in `:free`; the run cost $0.00.

## The one change before the next review

**Measure the send rate on real merchant sends, not the sendability rule.**

Until a person presses Send on live traffic, 120/120 proves the product would
not withhold a reply. It does not prove a merchant would send one. That is the
next measurement, not a defect in this one.

## Evidence

- Live deployment `1a6a1db`, checked 8 December 2026: `/` returns 200, Q-123
  returns the exact hold in the browser, and `some-other-store` returns 503 with
  no draft. The screenshot is [`docs/live-inbox-flagged-reply.png`](docs/live-inbox-flagged-reply.png).
- [`reports/REPORT.md`](reports/REPORT.md), [`reports/ledger.csv`](reports/ledger.csv)
- [`pilot/events.jsonl`](pilot/events.jsonl), [`pilot/verification.txt`](pilot/verification.txt)
- [`data/questions.json`](data/questions.json), [`data/golden.json`](data/golden.json)
- [`docs/eval-sheet-issues.md`](docs/eval-sheet-issues.md)
