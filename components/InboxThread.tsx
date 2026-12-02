"use client";

import type { InboxMessage } from "@/lib/inbox";
import type { DraftResponse } from "@/lib/types";
import type { Outcome } from "./Inbox";
import { messageTime } from "./InboxList";
import { ReplyBox } from "./ReplyBox";

const OUTCOME_TEXT: Record<Outcome, string> = {
  send_unchanged: "Sent unchanged.",
  send_edited: "Sent with your edit.",
  discarded: "Draft discarded.",
};

export function InboxThread({
  message,
  draft,
  outcome,
  loading,
  error,
  onDone,
}: {
  message: InboxMessage | null;
  draft: DraftResponse | null;
  outcome: Outcome | null;
  loading: boolean;
  error: string | null;
  onDone: (messageId: string, outcome: Outcome) => void;
}) {
  if (!message) {
    return (
      <section className="flex flex-1 items-center justify-center p-8 text-sm text-stone-500">
        Select a message to see the draft.
      </section>
    );
  }

  return (
    <section className="flex min-h-0 flex-1 flex-col bg-stone-50">
      <header className="border-b border-stone-200 bg-white px-5 py-3">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="text-sm font-semibold text-stone-900">
            {message.shopperFirstName}
          </h2>
          <span className="text-xs text-stone-500">
            {messageTime(message.receivedAt)}
          </span>
        </div>
        <p className="mt-0.5 text-xs text-stone-500">
          {message.productTitle} · {message.productId} · {message.subset}
        </p>
      </header>

      <div className="min-h-0 flex-1 overflow-y-auto px-5 py-5">
        <div className="max-w-2xl">
          <div className="rounded-2xl rounded-tl-sm border border-stone-200 bg-white px-4 py-3 text-sm text-stone-800 shadow-sm">
            {message.text}
          </div>

          {loading && (
            <p className="mt-4 text-sm text-stone-500">Writing a draft…</p>
          )}

          {error && (
            <p
              role="alert"
              className="mt-4 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800"
            >
              {error}
            </p>
          )}

          {draft && (
            <div className="mt-4">
              {draft.verdict === "flagged" && (
                <div className="mb-3 rounded-lg border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900">
                  <p className="font-semibold">This message needs a check.</p>
                  {draft.merchantNote && (
                    <p className="mt-1 text-amber-800">{draft.merchantNote}</p>
                  )}
                </div>
              )}

              {draft.verdict === "answered" && draft.merchantNote && (
                <p className="mb-3 text-xs text-stone-500">{draft.merchantNote}</p>
              )}

              {outcome ? (
                <div className="rounded-lg border border-stone-200 bg-white px-4 py-3 text-sm text-stone-700">
                  {OUTCOME_TEXT[outcome]}
                </div>
              ) : (
                <ReplyBox
                  key={message.id}
                  message={message}
                  draft={draft}
                  onDone={(result) => onDone(message.id, result)}
                />
              )}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
