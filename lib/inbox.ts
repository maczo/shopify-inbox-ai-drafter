/**
 * The demo inbox's message index.
 *
 * The 120 pilot questions and the 20 held-out questions stay in separate data
 * files: the replay reads only `questions.json`, so it must keep seeing exactly
 * 120 rows. This module is the only place the two sets are merged, and every
 * message is bound to the product id on its own CSV row — no detection.
 */
import heldoutRows from "../data/heldout.json" with { type: "json" };
import questionRows from "../data/questions.json" with { type: "json" };
import { getProduct } from "./docs.ts";
import type { Question } from "./types.ts";

export type InboxMessage = Question & {
  subset: "pilot" | "heldout";
  productTitle: string;
};

function toMessages(
  rows: Question[],
  subset: InboxMessage["subset"],
): InboxMessage[] {
  return rows.map((question) => ({
    ...question,
    subset,
    productTitle: getProduct(question.productId)?.title ?? question.productId,
  }));
}

const MESSAGES: InboxMessage[] = [
  ...toMessages(questionRows as unknown as Question[], "pilot"),
  ...toMessages(heldoutRows as unknown as Question[], "heldout"),
];

const BY_ID = new Map(MESSAGES.map((message) => [message.id, message]));

export function listMessages(): InboxMessage[] {
  return MESSAGES;
}

export function getMessage(questionId: string): InboxMessage | undefined {
  return BY_ID.get(questionId);
}
