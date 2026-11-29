/**
 * The approved honest-unknown reply.
 *
 * This is a fixed string, never a generated one. The launch bar measures
 * honest-unknown answers against this exact wording, so every flagged reply
 * must match it character for character — a paraphrase fails the bar.
 *
 * A holding reply must contain zero facts, so the validator below still runs
 * before the model's text is replaced: it is the safety net that records when
 * the model tried to slip a fact into a hold.
 */
export const HOLDING_TEMPLATE =
  "Thanks for asking. I don't want to guess on this, so I'll check with the shop and get back to you.";

const APPROVED = /(check|confirm|look into|get back|come back|follow up|ask the team)/i;

const FACT_MARKERS =
  /\d|\$|%|\b(ingredients?|contains?|lanolin|coconut|shea|beeswax|retinol|paraben|niacinamide|tocopherol|almond|oat|fragrance|sulfate|silicone|vegan|cruelty|shipping|refund|returns?|stock|size|ml|grams?)\b/i;

export type HoldingCheck = { ok: true } | { ok: false; reason: string };

export function checkHoldingReply(draft: string): HoldingCheck {
  const text = draft.trim();
  if (!text) return { ok: false, reason: "empty" };
  if (text.split(/\s+/).length > 60) return { ok: false, reason: "too long" };
  if (/\d/.test(text)) return { ok: false, reason: "contains a number" };
  if (FACT_MARKERS.test(text)) return { ok: false, reason: "contains a product fact" };
  if (!APPROVED.test(text)) return { ok: false, reason: "no holding phrase" };
  if (/[\[\]{}]/.test(text)) return { ok: false, reason: "contains a placeholder" };
  return { ok: true };
}
