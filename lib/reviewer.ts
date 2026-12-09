// AI Design Reviewer: one short evidence-based observation + one question, from summary numbers only.
import { chatJSON, AIUnavailable, BudgetPause, type OnUsage } from "./openrouter";
import { numbersSupported, type ReviewerInput } from "./builder";

const SYSTEM = `You review a homebuilder's proposed home against recorded comparable sales in Wake County, NC.
You receive only summary statistics, the proposal, the matching rules and the sale dates.
Write:
- "observation": at most 2 sentences comparing the proposal's target price, size, lot and price per sq ft with the comparable summary. Use only numbers that appear in the input, written as they appear (dollar amounts as whole dollars like $480,000).
- "question": one concrete question the builder could investigate next with more data.
Do not forecast prices, do not say why homes sold, do not claim demand, profitability or inventory, and do not recommend a price.`;

const SCHEMA = {
  type: "object", additionalProperties: false, required: ["observation", "question"],
  properties: { observation: { type: "string" }, question: { type: "string" } },
};

export type ReviewResult =
  | { status: "ok"; observation: string; question: string }
  | { status: "rejected"; message: string }
  | { status: "unavailable"; message: string };

export async function reviewPlan(input: ReviewerInput, opts: { onUsage?: OnUsage; fetchImpl?: typeof fetch } = {}): Promise<ReviewResult> {
  let out: { observation: string; question: string };
  try {
    out = await chatJSON({ feature: "review", schemaName: "design_review", schema: SCHEMA, system: SYSTEM, user: JSON.stringify(input) }, opts);
  } catch (e) {
    if (e instanceof BudgetPause) return { status: "unavailable", message: "AI review is paused to protect the demo budget. The calculated summary below is unaffected." };
    if (e instanceof AIUnavailable || e instanceof SyntaxError) return { status: "unavailable", message: "AI review is unavailable right now. The calculated summary below is unaffected." };
    return { status: "unavailable", message: "AI review failed. The calculated summary below is unaffected." };
  }
  const observation = String(out.observation ?? "").slice(0, 500), question = String(out.question ?? "").slice(0, 300);
  const check = numbersSupported(`${observation} ${question}`, input);
  if (!check.ok) return { status: "rejected", message: `The AI review cited numbers not in the comparable summary (${check.unsupported.join(", ")}), so it was not shown.` };
  return { status: "ok", observation, question };
}
