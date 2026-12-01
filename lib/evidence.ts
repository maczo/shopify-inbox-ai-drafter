import type { Evidence, VerifiedEvidence } from "./types";

/** Collapse whitespace and case so quotes survive line-wrap differences. */
export function normalize(text: string): string {
  return text.replace(/\s+/g, " ").trim().toLowerCase();
}

/**
 * Checks each quote is a real substring of the document bundle.
 * A quote shorter than 4 characters is treated as unverifiable — otherwise
 * something like "50" would match everywhere.
 */
export function verifyEvidence(
  evidence: Evidence[],
  docText: string,
): VerifiedEvidence[] {
  const haystack = normalize(docText);
  return evidence.map((item) => {
    const needle = normalize(item.quote ?? "");
    const longEnough = needle.length >= 4;
    return {
      ...item,
      ok: longEnough && haystack.includes(needle),
    };
  });
}

/**
 * An answered draft is released only when there is at least one quote and
 * every quote verifies. One bad quote downgrades the whole reply.
 */
export function allEvidenceVerified(evidence: VerifiedEvidence[]): boolean {
  return evidence.length > 0 && evidence.every((e) => e.ok);
}
