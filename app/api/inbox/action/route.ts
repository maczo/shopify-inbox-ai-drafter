import { NextResponse } from "next/server";
import { buildEvent, capture } from "@/lib/analytics";
import { isDrafterEnabled } from "@/lib/flags";
import { getMessage } from "@/lib/inbox";

export const runtime = "nodejs";
export const maxDuration = 60;

const ACTIONS = ["send_unchanged", "send_edited", "discard"] as const;
type Action = (typeof ACTIONS)[number];

function isAction(value: unknown): value is Action {
  return typeof value === "string" && (ACTIONS as readonly string[]).includes(value);
}

export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const { questionId, action, draftText, sentText, modelId, storeId } =
    (body ?? {}) as {
      questionId?: unknown;
      action?: unknown;
      draftText?: unknown;
      sentText?: unknown;
      modelId?: unknown;
      storeId?: unknown;
    };

  // ------------------------------------------------------------ validation
  //
  // Nothing is captured until every rule passes. An action that does not
  // describe a real merchant decision must never look like one in the data.

  const message =
    typeof questionId === "string" ? getMessage(questionId.trim()) : undefined;
  if (!message) {
    return NextResponse.json({ error: "Unknown question." }, { status: 400 });
  }

  if (!isAction(action)) {
    return NextResponse.json({ error: "Unknown action." }, { status: 400 });
  }

  if (typeof draftText !== "string" || typeof modelId !== "string") {
    return NextResponse.json(
      { error: "draftText and modelId are required." },
      { status: 400 },
    );
  }

  if (action === "discard") {
    if (sentText !== null) {
      return NextResponse.json(
        { error: "A discard has no sent text." },
        { status: 400 },
      );
    }
  } else {
    if (
      typeof sentText !== "string" ||
      sentText.trim() === "" ||
      draftText.trim() === ""
    ) {
      return NextResponse.json(
        { error: "Both the draft and the sent text are required." },
        { status: 400 },
      );
    }
    if (action === "send_unchanged" && sentText !== draftText) {
      return NextResponse.json(
        { error: "Send unchanged requires byte-identical text." },
        { status: 400 },
      );
    }
    if (action === "send_edited" && sentText === draftText) {
      return NextResponse.json(
        { error: "Send edited requires a changed draft." },
        { status: 400 },
      );
    }
  }

  // ---------------------------------------------------------------- the gate

  const store = typeof storeId === "string" ? storeId.trim() : "";
  const decision = await isDrafterEnabled(store);

  if (!decision.on) {
    return NextResponse.json(
      {
        error:
          "The AI reply drafter is not enabled for this store. Nothing was recorded.",
        flag: { key: "inbox-ai-reply-drafter", store: decision.store, on: false },
        reason: decision.reason,
      },
      { status: 503 },
    );
  }

  // ---------------------------------------------------------------- capture

  const name =
    action === "send_unchanged"
      ? "ai_draft_sent_unchanged"
      : action === "send_edited"
        ? "ai_draft_sent_edited"
        : "ai_draft_discarded";

  const event = buildEvent({
    event: name,
    questionId: message.id,
    productId: message.productId,
    draftText,
    sentText: action === "discard" ? null : (sentText as string),
    modelId,
  });

  const captured = await capture(event, decision.store);
  if (!captured.ok) {
    return NextResponse.json(
      {
        error: "The action was not recorded, so it was not accepted.",
        reason: captured.error,
      },
      { status: 502 },
    );
  }

  return NextResponse.json({ event });
}
