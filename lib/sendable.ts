/**
 * The one sendability rule.
 *
 * A replay has no merchant, so "would a merchant send this unchanged?" is
 * decided by the guarantees the drafter already enforces plus the checks the
 * launch bars need. This module is the only copy of that decision: the replay
 * and the grading report both call it, so neither can grade a rule the product
 * does not ship.
 */
import { findUnbackedAbsence } from "./claims.ts";
import { allEvidenceVerified } from "./evidence.ts";
import { HOLDING_TEMPLATE } from "./holding.ts";
import type { VerifiedEvidence } from "./types.ts";

/** Document annotations and markup that must never reach a shopper. */
const TAG = /\[(?:coconut-derived|also known as):/i;
const PLACEHOLDER = /As an AI|\[name\]|\*\*|^\s*[-*]\s|https?:\/\//im;

/**
 * A price in the draft must also appear in the product document. Formats are
 * compared by digits only, so "$18" matches a page that says "$18.00".
 */
function hasInventedPrice(text: string, docText: string): boolean {
  const prices = text.match(/\$\s?\d+(?:\.\d{1,2})?/g) ?? [];
  return prices.some(
    (price) => !docText.includes(price.replace(/[$\s]/g, "")),
  );
}

export function isSendable(
  result: {
    verdict: string;
    draft: string;
    evidence: VerifiedEvidence[];
  },
  docText: string,
): boolean {
  const text = (result.draft ?? "").trim();
  if (!text) return false;
  if (TAG.test(text) || PLACEHOLDER.test(text)) return false;
  if (text.split(/\s+/).length > 70) return false;
  if (hasInventedPrice(text, docText)) return false;

  if (result.verdict === "answered") {
    const evidence = result.evidence ?? [];
    if (!allEvidenceVerified(evidence)) return false;
    return findUnbackedAbsence(text, evidence).length === 0;
  }

  // A flagged reply is sendable only as the approved wording, word for word.
  return text === HOLDING_TEMPLATE;
}
