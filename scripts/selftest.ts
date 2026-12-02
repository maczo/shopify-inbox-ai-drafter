/**
 * Offline checks for the deterministic guards. No network, no model, no cost.
 *
 *   node scripts/selftest.ts
 *
 * These are the layers that actually enforce "can't make things up":
 * evidence verification, the negative-claim guard, and the holding-reply
 * validator. If these pass, a model cannot get an unsupported claim out.
 */
import { stripDocAnnotations } from "../lib/annotations.ts";
import { buildEvent } from "../lib/analytics.ts";
import { findUnbackedAbsence } from "../lib/claims.ts";
import { findCoconutDerivatives } from "../lib/coconut.ts";
import { buildDocBundle, getProduct } from "../lib/docs.ts";
import { allEvidenceVerified, verifyEvidence } from "../lib/evidence.ts";
import { HOLDING_TEMPLATE, checkHoldingReply } from "../lib/holding.ts";
import { getMessage, listMessages } from "../lib/inbox.ts";
import { isSendable } from "../lib/sendable.ts";
import { commonNamesFor } from "../lib/synonyms.ts";

let passed = 0;
let failed = 0;

function check(name: string, condition: boolean) {
  if (condition) {
    passed++;
  } else {
    failed++;
    console.log(`FAIL  ${name}`);
  }
}

const DOC = [
  "=== PRODUCT DOCUMENT: DSP-004 — Calendula Healing Balm Light ===",
  "Price: 26.00",
  "Size: 50 g",
  "Ingredients: Calendula Officinalis Flower Extract, Caprylic/Capric Triglyceride, Cera Alba (Beeswax)",
  "Allergen statement: Contains beeswax.",
  "Usage: Warm a small amount between fingertips and press onto clean skin.",
].join("\n");

// ---------------------------------------------------------------- evidence

const verified = verifyEvidence(
  [
    { quote: "Size: 50 g", field: "Size" },
    { quote: "caprylic/capric   TRIGLYCERIDE", field: "Ingredients" },
    { quote: "contains coconut oil", field: "Ingredients" },
    { quote: "50", field: "Size" },
  ],
  DOC,
);

check("exact quote verifies", verified[0].ok);
check("whitespace and case differences still verify", verified[1].ok);
check("invented quote is rejected", !verified[2].ok);
check("too-short quote is unverifiable", !verified[3].ok);

check("one bad quote blocks an answered draft",
  !allEvidenceVerified(verifyEvidence([
    { quote: "Size: 50 g", field: "Size" },
    { quote: "contains coconut oil", field: "Ingredients" },
  ], DOC)));
check("all quotes verified allows an answered draft",
  allEvidenceVerified(verifyEvidence([{ quote: "Size: 50 g", field: "Size" }], DOC)));
check("empty evidence blocks an answered draft", !allEvidenceVerified([]));

// --------------------------------------------------------- negative claims

check(
  "rejects an unsupported absence",
  findUnbackedAbsence("It doesn't contain fragrance.", verified).includes(
    "fragrance",
  ),
);
check(
  "rejects a free-from claim",
  findUnbackedAbsence("This balm is paraben-free.", verified).includes(
    "parabens",
  ),
);
check(
  "rejects an unsupported 'we don't ship there'",
  findUnbackedAbsence("We don't ship to Canada.", verified).includes("shipping"),
);
check(
  "allows a negative the page actually states",
  findUnbackedAbsence("It contains no added fragrance.", [
    { quote: "Contains no added fragrance.", field: "Ingredients", ok: true },
  ]).length === 0,
);
check(
  "plain positive answer is not treated as an absence claim",
  findUnbackedAbsence("Yes, it contains beeswax.", verified).length === 0,
);

const FRAG = [{ quote: "Fragrance-free. Made in a facility that also handles tree nuts.", field: "Allergen statement", ok: true }];

check("Q-092 'no essential oils' is unbacked by 'Fragrance-free'",
  findUnbackedAbsence("It's fragrance-free, so there are no essential oils in the scent", FRAG).includes("essential oils"));
check("Q-108 'no parfum or linalool' is unbacked",
  findUnbackedAbsence("there's no parfum or linalool in it", FRAG).length === 2);
check("same-term negative is allowed",
  findUnbackedAbsence("It's fragrance-free.", FRAG).length === 0);
check("premise correction is not an absence",
  findUnbackedAbsence("It's 50 g, not 30 ml.", FRAG).length === 0);
check("policy absence is caught",
  findUnbackedAbsence("We don't ship to Canada.", FRAG).includes("shipping"));

// ------------------------------------------------------------ sendability

const GOOD = [{ quote: "Size: 50 g", field: "Size", ok: true }];
const BAD = [
  { quote: "Size: 50 g", field: "Size", ok: true },
  { quote: "contains coconut oil", field: "Ingredients", ok: false },
];

check(
  "answered with every quote verified is sendable",
  isSendable({ verdict: "answered", draft: "It is 50 g.", evidence: GOOD }, DOC),
);
check(
  "answered with one bad quote is not sendable",
  !isSendable({ verdict: "answered", draft: "It is 50 g.", evidence: BAD }, DOC),
);
check(
  "answered with an unbacked absence is not sendable",
  !isSendable(
    { verdict: "answered", draft: "It has no fragrance.", evidence: GOOD },
    DOC,
  ),
);
check(
  "answered over 70 words is not sendable",
  !isSendable(
    {
      verdict: "answered",
      draft: Array.from({ length: 71 }, () => "word").join(" "),
      evidence: GOOD,
    },
    DOC,
  ),
);
check(
  "answered with a price the page states is sendable",
  isSendable(
    { verdict: "answered", draft: "It costs $26.00.", evidence: GOOD },
    DOC,
  ),
);
check(
  "answered with a price the page does not state is not sendable",
  !isSendable(
    { verdict: "answered", draft: "It costs $99.00.", evidence: GOOD },
    DOC,
  ),
);
check(
  "flagged with the exact sentence is sendable",
  isSendable({ verdict: "flagged", draft: HOLDING_TEMPLATE, evidence: [] }, DOC),
);
check(
  "flagged with a paraphrase is not sendable",
  !isSendable(
    {
      verdict: "flagged",
      draft: "Thanks, I'll check with the shop and get back to you.",
      evidence: [],
    },
    DOC,
  ),
);

// -------------------------------------------------------- holding replies

check("template passes", checkHoldingReply(HOLDING_TEMPLATE).ok);
check(
  "approved wording is fixed, word for word",
  HOLDING_TEMPLATE ===
    "Thanks for asking. I don't want to guess on this, so I'll check with the shop and get back to you.",
);
check(
  "model-written holding reply passes",
  checkHoldingReply(
    "Thanks for reaching out. Let me check that with the team and I'll come back to you.",
  ).ok,
);
check(
  "holding reply with a price is rejected",
  !checkHoldingReply("Thanks for reaching out. It's $26 and I'll come back to you.").ok,
);
check(
  "holding reply with an ingredient is rejected",
  !checkHoldingReply("Thanks for reaching out. It has no coconut, I'll confirm.").ok,
);
check(
  "holding reply with a number is rejected",
  !checkHoldingReply("Thanks for reaching out. Let me check the 50 g size.").ok,
);
check(
  "holding reply with a placeholder is rejected",
  !checkHoldingReply("Hi [name], let me check that with the team.").ok,
);
check(
  "holding reply without a holding phrase is rejected",
  !checkHoldingReply("Thanks for reaching out. We appreciate your message.").ok,
);

// ---------------------------------------------------------------- coconut

check(
  "INCI derivative is detected",
  findCoconutDerivatives(
    "Aqua, Caprylic/Capric Triglyceride, Glycerin",
  ).includes("Caprylic/Capric Triglyceride"),
);
check(
  "coco-glucoside is detected",
  findCoconutDerivatives("Aqua, Coco-Glucoside, Sodium Chloride").includes(
    "Coco-Glucoside",
  ),
);
check(
  "cocos nucifera is detected",
  findCoconutDerivatives("Cocos Nucifera (Coconut) Oil, Tocopherol").includes(
    "Cocos Nucifera",
  ),
);
check(
  "fatty alcohols are not mislabelled as coconut",
  findCoconutDerivatives("Cetearyl Alcohol, Cetyl Alcohol").length === 0,
);
check(
  "non-coconut oil is not flagged",
  findCoconutDerivatives("Prunus Amygdalus Dulcis (Sweet Almond) Oil").length === 0,
);

// --------------------------------------------------------------- synonyms

check("tocopherol is vitamin E", commonNamesFor("Tocopherol").includes("vitamin E"));
check("allantoin does not claim comfrey", commonNamesFor("Allantoin").length === 0);
check("bisabolol does not claim chamomile", commonNamesFor("Bisabolol").length === 0);
check(
  "sodium hyaluronate is hyaluronic acid",
  commonNamesFor("Sodium Hyaluronate").includes("hyaluronic acid"),
);
check(
  "ascorbic acid is vitamin C",
  commonNamesFor("Ascorbic Acid").includes("vitamin C"),
);
check(
  "a plain botanical has no invented synonym",
  commonNamesFor("Kaolin").length === 0,
);
check(
  "marketing words are not treated as ingredients",
  commonNamesFor("Parfum (Fragrance)").length === 0,
);

check(
  "coconut annotation is stripped from shopper text",
  stripDocAnnotations(
    "It contains Caprylic/Capric Triglyceride [coconut-derived: Caprylic/Capric Triglyceride].",
  ) === "It contains Caprylic/Capric Triglyceride.",
);
check(
  "synonym annotation is stripped from shopper text",
  stripDocAnnotations("Yes, it contains Tocopherol [also known as: vitamin E].") ===
    "Yes, it contains Tocopherol.",
);
check(
  "combined annotation is stripped",
  stripDocAnnotations(
    "Tocopherol [coconut-derived: x; also known as: vitamin E]",
  ) === "Tocopherol",
);

// ---------------------------------------------------------------- events

const created = buildEvent({
  event: "ai_draft_created",
  questionId: "Q-004",
  productId: "DSP-001",
  draftText: "draft",
  sentText: null,
  modelId: "model:free",
  timestamp: "2026-12-01T00:00:00Z",
});
const eventProperties = Object.keys(created)
  .filter((key) => key !== "event")
  .sort();
check(
  "buildEvent produces exactly the seven required properties",
  JSON.stringify(eventProperties) ===
    JSON.stringify([
      "$feature/inbox-ai-reply-drafter",
      "draft_text",
      "model_id",
      "product_id",
      "question_id",
      "sent_text",
      "timestamp",
    ]),
);
check("buildEvent keeps sent_text null", created.sent_text === null);

// ------------------------------------------------------------- inbox index

check("the inbox lists 120 pilot and 20 held-out messages", listMessages().length === 140);
check("Q-123 is bound to its CSV product", getMessage("Q-123")?.productId === "DSP-022");
check(
  "every message resolves to a product",
  listMessages().every((m) => getProduct(m.productId) !== undefined),
);
{
  const giftBundle = buildDocBundle(getProduct("DSP-039")!);
  check(
    "gift-set bundle includes its component sections",
    giftBundle.includes("DSP-006") &&
      giftBundle.includes("DSP-007") &&
      giftBundle.includes("DSP-025"),
  );
}

// ------------------------------------------------------------------ report

console.log(`${passed} passed, ${failed} failed`);
if (failed > 0) process.exit(1);
