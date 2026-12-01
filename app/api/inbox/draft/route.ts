import { NextResponse } from "next/server";
import { buildEvent, capture } from "@/lib/analytics";
import { generateDraft } from "@/lib/drafter";
import { isDrafterEnabled } from "@/lib/flags";
import { getMessage } from "@/lib/inbox";

export const runtime = "nodejs";
export const maxDuration = 60;

export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const { questionId, storeId } = (body ?? {}) as {
    questionId?: unknown;
    storeId?: unknown;
  };

  // The message row is the only source of the question and product ids. A
  // client cannot choose a product, and an unknown message drafts nothing.
  const message =
    typeof questionId === "string" ? getMessage(questionId.trim()) : undefined;
  if (!message) {
    return NextResponse.json(
      { error: "Unknown question." },
      { status: 400 },
    );
  }

  // ---------------------------------------------------------------- the gate
  //
  // Checked server-side on every draft request. No store, no flag, or a
  // PostHog failure all mean OFF: no model call, no draft, no event.
  const store = typeof storeId === "string" ? storeId.trim() : "";
  const decision = await isDrafterEnabled(store);

  if (!decision.on) {
    return NextResponse.json(
      {
        error:
          "The AI reply drafter is not enabled for this store. No draft was generated.",
        flag: { key: "inbox-ai-reply-drafter", store: decision.store, on: false },
        reason: decision.reason,
      },
      { status: 503 },
    );
  }

  try {
    const result = await generateDraft({
      productId: message.productId,
      message: message.text,
    });

    // Only a successful draft is recorded, and only with the ids the message
    // carried and the model that actually answered.
    const captured = await capture(
      buildEvent({
        event: "ai_draft_created",
        questionId: message.id,
        productId: message.productId,
        draftText: result.draft,
        sentText: null,
        modelId: result.model,
      }),
      decision.store,
    );

    if (!captured.ok) {
      return NextResponse.json(
        {
          error:
            "The draft was generated but could not be recorded, so it was not shown.",
          reason: captured.error,
        },
        { status: 502 },
      );
    }

    return NextResponse.json({ ...result, questionId: message.id });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Something went wrong." },
      { status: 502 },
    );
  }
}
