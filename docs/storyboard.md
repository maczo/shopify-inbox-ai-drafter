# Storyboard — Shopify Inbox AI Drafter

**Audience:** Eric, at the December review.
**Question the deck answers:** do merchants trust AI replies enough to launch?
**Deliverable:** `Shopify Inbox AI Drafter - deck.html` — 13 slides, 16:9, prints to PDF.

Titles only. No colour, no charts at this stage. If these thirteen lines don't
tell the story, the deck doesn't work.

## Read the titles

1. Do merchants trust AI replies enough to launch?
2. 118 of 120 replies were ready to send — and two invented an ingredient, so we stopped.
3. The questions that break a drafter are the ones the product page can't answer.
4. One message in, one page-grounded draft — or a flag, with no draft at all.
5. Every tool earns its place by removing a way the reply can be wrong.
6. The model proposes; the code decides whether the reply is allowed out.
7. We tested all 120 questions and threw away nearly three-quarters of the answer key.
8. One bar cleared; the other two failed — and one rule closes both.
9. Both failures made the same move: a missing field became a "no".
10. STOP — and one rule, applied whole, is the only thing that clears it.
11. The sentence is live and verified. The routing is still the open item.
12. The decision is about this drafter; the lessons are about trust.
13. Re-run the 120 under the tightened rule, then bring the three bars back to the review.

## The boxes

| # | Area | The claim it lands | Exhibit |
|---|---|---|---|
| 01 | Cover | The question the whole deck answers | Title + four figures |
| 02 | The answer | 98.3% send-ready, two invented, still a stop | Three verdict cells + STOP |
| 03 | The problem | A silent page is the hard case, and the common one | Shopper message vs page excerpt; 43 of 120 |
| 04 | What we built | Draft or flag, with a flag as a first-class outcome | Live screenshot + three-step flow |
| 05 | What it runs on | Tools earn their place by closing failure modes | Seven-row stack table |
| 06 | The guarantee | Four checks after generation, one of them too broad | Pipeline + four gate cards |
| 07 | The test | The labels were unreliable; the judge was adjudicated | 33/87 split + judge panel + 238→120 |
| 08 | The result | One pass, two fails, both from the same place | Three verdict cards |
| 09 | The failures | Two rows, one behaviour: blank treated as "no" | Two quote cards |
| 10 | The call | STOP; the rule works whole, not half | STOP block + rule + wording/routing |
| 11 | What's live | The sentence and the switch are proven; routing isn't | Check table + exact sentence + caveat |
| 12 | Key insights | The lessons are about trust, not model quality | Three insights, each with its number |
| 13 | The ask | Re-run, then return to the review | Three steps + closing line |

## The three insights

1. **Trust is a floor, not an average.** 118 of 120 send-ready; two invented ingredients stop the launch.
2. **Blank is not "no".** Both failures turned a missing field into a negative claim.
3. **A model can't grade its own homework.** Every claim is re-checked in code — and the check must name the exact claim.

## Deliberately out

Market sizing, competitor scan, a roadmap beyond the re-run, per-question detail,
and the key-rotation / key-prompt material.

## Build notes

- One self-contained HTML file, no dependencies, keyboard navigation, print
  stylesheet for a 13-page PDF.
- Accent green for verified/pass; red only for failure and stop.
- Quoted page text and replies are monospaced verbatim, because verbatim is the
  product.
