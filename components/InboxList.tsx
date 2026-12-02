"use client";

import type { InboxMessage } from "@/lib/inbox";

const MONTHS = [
  "Jan", "Feb", "Mar", "Apr", "May", "Jun",
  "Jul", "Aug", "Sep", "Oct", "Nov", "Dec",
];

/** Deterministic UTC stamp, so server and client render the same string. */
export function messageTime(iso: string): string {
  const [date, clock] = iso.split("T");
  if (!date || !clock) return iso;
  const [, month, day] = date.split("-");
  return `${day} ${MONTHS[Number(month) - 1] ?? ""} ${clock.slice(0, 5)}`;
}

export function InboxList({
  messages,
  selectedId,
  onSelect,
}: {
  messages: InboxMessage[];
  selectedId: string | null;
  onSelect: (message: InboxMessage) => void;
}) {
  return (
    <aside className="flex h-64 shrink-0 flex-col border-b border-stone-200 bg-white md:h-full md:w-80 md:border-b-0 md:border-r">
      <header className="flex items-baseline justify-between border-b border-stone-200 px-4 py-3">
        <h1 className="text-sm font-semibold tracking-tight text-stone-900">Inbox</h1>
        <span className="text-xs text-stone-500">{messages.length} messages</span>
      </header>
      <ul className="min-h-0 flex-1 overflow-y-auto">
        {messages.map((message) => {
          const selected = message.id === selectedId;
          return (
            <li key={message.id} className="border-b border-stone-100 last:border-b-0">
              <button
                type="button"
                onClick={() => onSelect(message)}
                aria-current={selected ? "true" : undefined}
                className={`block w-full px-4 py-3 text-left transition-colors ${
                  selected ? "bg-stone-900 text-stone-50" : "hover:bg-stone-50"
                }`}
              >
                <div className="flex items-baseline justify-between gap-2">
                  <span className="truncate text-sm font-medium">
                    {message.shopperFirstName}
                  </span>
                  <span
                    className={`shrink-0 text-[11px] ${
                      selected ? "text-stone-400" : "text-stone-400"
                    }`}
                  >
                    {messageTime(message.receivedAt)}
                  </span>
                </div>
                <p
                  className={`mt-1 line-clamp-2 text-xs ${
                    selected ? "text-stone-300" : "text-stone-600"
                  }`}
                >
                  {message.text}
                </p>
                <div className="mt-2 flex items-center justify-between gap-2">
                  <span
                    className={`truncate text-[11px] ${
                      selected ? "text-stone-400" : "text-stone-500"
                    }`}
                  >
                    {message.productTitle}
                  </span>
                  <span
                    className={`shrink-0 rounded-full px-1.5 py-0.5 text-[10px] uppercase tracking-wide ${
                      message.subset === "pilot"
                        ? selected
                          ? "bg-stone-700 text-stone-200"
                          : "bg-stone-100 text-stone-500"
                        : selected
                          ? "bg-amber-500/20 text-amber-200"
                          : "bg-amber-50 text-amber-700"
                    }`}
                  >
                    {message.subset}
                  </span>
                </div>
              </button>
            </li>
          );
        })}
      </ul>
    </aside>
  );
}
