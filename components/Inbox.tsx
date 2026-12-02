"use client";

import { useMemo, useRef, useState } from "react";
import type { InboxMessage } from "@/lib/inbox";
import type { DraftResponse } from "@/lib/types";
import { InboxList } from "./InboxList";
import { InboxThread } from "./InboxThread";

const STORE = "inbox-ai-dev-store";

export type Outcome = "send_unchanged" | "send_edited" | "discarded";

function errorText(body: { error?: string; reason?: string }): string {
  return [body.error, body.reason].filter(Boolean).join(" ") || "Something went wrong.";
}

export function Inbox({ messages }: { messages: InboxMessage[] }) {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [drafts, setDrafts] = useState<Map<string, DraftResponse>>(new Map());
  const [outcomes, setOutcomes] = useState<Map<string, Outcome>>(new Map());
  const [errors, setErrors] = useState<Map<string, string>>(new Map());
  const [loadingId, setLoadingId] = useState<string | null>(null);

  // The refs are the once-only guard. State alone can lag behind a fast second
  // click, which would fire a second ai_draft_created for the same question.
  const draftsRef = useRef<Map<string, DraftResponse>>(new Map());
  const pendingRef = useRef<Set<string>>(new Set());

  const selected = useMemo(
    () => messages.find((message) => message.id === selectedId) ?? null,
    [messages, selectedId],
  );

  async function open(message: InboxMessage) {
    setSelectedId(message.id);
    if (draftsRef.current.has(message.id) || pendingRef.current.has(message.id)) {
      return;
    }

    pendingRef.current.add(message.id);
    setLoadingId(message.id);
    setErrors((current) => {
      const next = new Map(current);
      next.delete(message.id);
      return next;
    });

    try {
      const response = await fetch("/api/inbox/draft", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ questionId: message.id, storeId: STORE }),
      });
      const body = (await response.json()) as DraftResponse & {
        error?: string;
        reason?: string;
      };
      if (!response.ok) throw new Error(errorText(body));

      draftsRef.current.set(message.id, body);
      setDrafts(new Map(draftsRef.current));
    } catch (error) {
      pendingRef.current.delete(message.id);
      setErrors((current) =>
        new Map(current).set(
          message.id,
          error instanceof Error ? error.message : "The draft could not be written.",
        ),
      );
    } finally {
      setLoadingId((current) => (current === message.id ? null : current));
    }
  }

  function finish(messageId: string, outcome: Outcome) {
    setOutcomes((current) => new Map(current).set(messageId, outcome));
  }

  return (
    <div className="flex h-screen flex-col overflow-hidden md:flex-row">
      <InboxList
        messages={messages}
        selectedId={selectedId}
        onSelect={open}
      />
      <InboxThread
        message={selected}
        draft={selected ? drafts.get(selected.id) ?? null : null}
        outcome={selected ? outcomes.get(selected.id) ?? null : null}
        loading={selected ? loadingId === selected.id : false}
        error={selected ? errors.get(selected.id) ?? null : null}
        onDone={finish}
      />
    </div>
  );
}
