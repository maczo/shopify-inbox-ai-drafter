"use client";

import { useState } from "react";
import { HOLDING_TEMPLATE } from "@/lib/holding";
import type { InboxMessage } from "@/lib/inbox";
import type { DraftResponse } from "@/lib/types";
import type { Outcome } from "./Inbox";

const STORE = "inbox-ai-dev-store";

export function ReplyBox({
  message,
  draft,
  onDone,
}: {
  message: InboxMessage;
  draft: DraftResponse;
  onDone: (outcome: Outcome) => void;
}) {
  const [text, setText] = useState(draft.draft);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const flagged = draft.verdict === "flagged";
  // A flagged reply is only sendable as the approved sentence, word for word.
  const approvedHold = !flagged || text === HOLDING_TEMPLATE;
  const canSend = !busy && text.trim() !== "" && approvedHold;

  async function act(action: Outcome, sentText: string | null) {
    setBusy(true);
    setError(null);
    try {
      const response = await fetch("/api/inbox/action", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          questionId: message.id,
          action,
          draftText: draft.draft,
          sentText,
          modelId: draft.model,
          storeId: STORE,
        }),
      });
      const body = (await response.json()) as { error?: string; reason?: string };
      if (!response.ok) {
        throw new Error(
          [body.error, body.reason].filter(Boolean).join(" ") ||
            "The action was not recorded.",
        );
      }
      onDone(action);
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : "The action was not recorded.",
      );
    } finally {
      setBusy(false);
    }
  }

  function send() {
    const action: Outcome =
      text === draft.draft ? "send_unchanged" : "send_edited";
    void act(action, text);
  }

  return (
    <div>
      <textarea
        aria-label="Reply"
        value={text}
        onChange={(event) => setText(event.target.value)}
        rows={7}
        disabled={busy}
        className="w-full resize-y rounded-xl border border-stone-300 bg-white px-4 py-3 text-sm leading-relaxed text-stone-900 shadow-sm outline-none focus:border-stone-500 disabled:opacity-60"
      />

      {flagged && !approvedHold && (
        <p className="mt-2 text-xs text-amber-800">
          Send is disabled because the approved sentence was changed.
        </p>
      )}

      {error && (
        <p role="alert" className="mt-2 text-sm text-red-700">
          {error}
        </p>
      )}

      <div className="mt-3 flex items-center gap-2">
        <button
          type="button"
          onClick={send}
          disabled={!canSend}
          className="rounded-lg bg-stone-900 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-stone-700 disabled:cursor-not-allowed disabled:bg-stone-300"
        >
          Send
        </button>
        <button
          type="button"
          onClick={() => void act("discarded", null)}
          disabled={busy}
          className="rounded-lg border border-stone-300 bg-white px-4 py-2 text-sm font-medium text-stone-700 transition-colors hover:bg-stone-100 disabled:cursor-not-allowed disabled:opacity-50"
        >
          Discard
        </button>
        <span className="ml-auto text-xs text-stone-400">
          {text === draft.draft ? "Unedited draft" : "Edited"}
        </span>
      </div>
    </div>
  );
}
