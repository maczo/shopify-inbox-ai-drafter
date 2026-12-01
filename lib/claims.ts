/**
 * Negative-claim guard.
 *
 * The absence rule says the drafter must never turn a missing fact into a
 * negative answer. A weak model can still try ("we don't ship there", "it's
 * paraben-free"). A negative claim is only allowed when a verified quote makes
 * the *same* negative statement: "fragrance-free" does not license "no
 * essential oils", and "made in a nut-free facility" does not license "no
 * tree nuts".
 *
 * `findUnbackedAbsence` returns the terms a draft asserts absent whose
 * supporting quotes do not mention that same term in a negative construction.
 * An empty array means the draft is allowed through.
 */
import type { VerifiedEvidence } from "./types";

type Term = {
  /** Name returned to the caller and shown in the merchant note. */
  name: string;
  /** Matches the term and its ordinary variants. */
  re: RegExp;
};

/**
 * Ingredients and policies the drafter might assert absent. Terms are matched
 * as whole words; longer terms come first so "tree nuts" is reported before
 * the bare "nuts" pattern can add a second entry.
 */
const TERMS: Term[] = [
  { name: "tree nuts", re: /\btree nuts?\b/ },
  { name: "nuts", re: /\bnuts?\b/ },
  { name: "essential oils", re: /\bessential oils?\b/ },
  { name: "fragrance", re: /\bfragrance\b/ },
  { name: "parfum", re: /\bparfum\b/ },
  { name: "linalool", re: /\blinalool\b/ },
  { name: "parabens", re: /\bparabens?\b/ },
  { name: "sulfates", re: /\bsul(?:f|ph)ates?\b/ },
  { name: "silicones", re: /\bsilicones?\b/ },
  { name: "alcohol", re: /\balcohol\b/ },
  { name: "retinol", re: /\bretinol\b/ },
  { name: "lanolin", re: /\blanolin\b/ },
  { name: "coconut", re: /\bcoconut\b/ },
  { name: "gluten", re: /\bgluten\b/ },
  { name: "soy", re: /\bsoy\b/ },
  { name: "dairy", re: /\bdairy\b/ },
  { name: "dyes", re: /\bdyes?\b|\bcolou?rants?\b/ },
  { name: "preservatives", re: /\bpreservatives?\b/ },
  { name: "shipping", re: /\bship(?:s|ped|ping|ment)?\b|\bdeliver(?:y|ies)?\b/ },
  { name: "returns", re: /\breturns?\b/ },
  { name: "refunds", re: /\brefunds?\b/ },
  { name: "stock", re: /\bstock\b/ },
  { name: "discounts", re: /\bdiscounts?\b|\bcoupons?\b|\bpromo(?:tion|s)?\b/ },
  { name: "vegan", re: /\bvegan\b/ },
  { name: "cruelty", re: /\bcruelty\b|\btested on animals\b|\banimal testing\b/ },
];

/** Words that open a negative statement. The negated clause runs to punctuation. */
const NEGATION =
  /\b(?:no|not|never|without|free of|free from|doesn'?t|don'?t|isn'?t|aren'?t|does not|do not|is not|are not|can'?t|cannot)\b/gi;

/**
 * Terms the text states are absent. Two forms are recognised:
 *  - a `<term>-free` compound ("fragrance-free", "paraben-free");
 *  - a negated clause ("no parfum or linalool", "doesn't contain fragrance"),
 *    which covers every term up to the next sentence break.
 */
function assertedTerms(text: string): string[] {
  const lower = text.toLowerCase();
  const found: string[] = [];

  for (const term of TERMS) {
    const free = new RegExp(`(?:${term.re.source})\\s*-\\s*free`, "i");
    if (free.test(lower)) found.push(term.name);
  }

  NEGATION.lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = NEGATION.exec(lower)) !== null) {
    const rest = lower.slice(match.index + match[0].length);
    const end = rest.search(/[.;!?]/);
    const clause = end === -1 ? rest : rest.slice(0, end);
    for (const term of TERMS) {
      if (term.re.test(clause)) found.push(term.name);
    }
  }

  return [...new Set(found)];
}

/**
 * Terms a draft asserts absent with no same-term backing in `evidence`.
 * Only quotes that verified against the document count.
 */
export function findUnbackedAbsence(
  draft: string,
  evidence: VerifiedEvidence[],
): string[] {
  const asserted = assertedTerms(draft);
  if (asserted.length === 0) return [];

  const backed = new Set<string>();
  for (const item of evidence) {
    if (!item.ok) continue;
    for (const term of assertedTerms(item.quote ?? "")) backed.add(term);
  }

  return asserted.filter((term) => !backed.has(term));
}

const NEGATIVE_CLAIM =
  /\b(free of|free from|fragrance[- ]free|paraben[- ]free|nut[- ]free|vegan|cruelty[- ]free|gluten[- ]free)\b|(doesn'?t|does not|don'?t|do not|isn'?t|is not)\s+(contain|include|have|offer|ship|deliver|test)\b|\b(not|never)\s+(tested|available|offered|included|recommended|sold)\b|\bno\s+(parabens?|fragrance|lanolin|coconut|nuts?|tree nuts?|retinol|alcohol|sulfates?|sulphates?|essential oils)\b/i;

const NEGATIVE_IN_DOC =
  /\b(free of|free from|fragrance[- ]free|paraben[- ]free|nut[- ]free|vegan|cruelty[- ]free|not tested|never tested|no added|without)\b|\bnot\s+(contain|include|tested|available|offered)\b|\bno\s+(parabens?|fragrance|lanolin|coconut|nuts?|retinol|alcohol|sulfates?)\b/i;

export function assertsAbsence(draft: string): boolean {
  return NEGATIVE_CLAIM.test(draft);
}

export function evidenceBacksAbsence(evidence: VerifiedEvidence[]): boolean {
  return evidence.some((item) => item.ok && NEGATIVE_IN_DOC.test(item.quote));
}
