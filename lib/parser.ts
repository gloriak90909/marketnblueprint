// Natural-language search → complete, validated filter state. The model never writes SQL.
import { chatJSON, AIUnavailable, BudgetPause, type OnUsage } from "./openrouter";
import { Filters, PriceOp, priceBounds, validate, SALE_WINDOW, DEFAULT_BUILT_MIN } from "./filters";

type ModelOut = {
  cities: string[];
  styles: string[];
  price: { op: PriceOp; value: number; value2: number | null } | null;
  stories: number | null;
  sqft_min: number | null; sqft_max: number | null;
  baths_min: number | null; baths_max: number | null;
  acres_min: number | null; acres_max: number | null;
  built_min: number | null;
  sold_from: string | null; sold_to: string | null;
  unsupported: string[];
};

const nn = (t: string) => ({ type: [t, "null"] });

export function schema(cities: string[], styles: string[]) {
  return {
    type: "object",
    additionalProperties: false,
    required: ["cities", "styles", "price", "stories", "sqft_min", "sqft_max", "baths_min", "baths_max", "acres_min", "acres_max", "built_min", "sold_from", "sold_to", "unsupported"],
    properties: {
      cities: { type: "array", items: { type: "string", enum: cities }, description: "Empty = all cities. Two cities = side-by-side comparison." },
      styles: { type: "array", items: { type: "string", enum: styles } },
      price: {
        anyOf: [
          { type: "null" },
          { type: "object", additionalProperties: false, required: ["op", "value", "value2"], properties: { op: { type: "string", enum: ["around", "exactly", "under", "over", "between"] }, value: { type: "number" }, value2: nn("number") } },
        ],
      },
      stories: nn("number"),
      sqft_min: nn("number"), sqft_max: nn("number"),
      baths_min: nn("number"), baths_max: nn("number"),
      acres_min: nn("number"), acres_max: nn("number"),
      built_min: { type: ["integer", "null"], description: "Minimum construction year; null = any year" },
      sold_from: nn("string"), sold_to: nn("string"),
      unsupported: { type: "array", items: { type: "string" }, description: "Requested constraints this schema cannot express (e.g. bedrooms, schools, garage)" },
    },
  };
}

const SYSTEM = `You convert a homebuilder's question about Wake County, NC home sales into a COMPLETE filter state as JSON.
Rules:
- Start from the prior filter state. Keep every prior filter unless the question changes or removes it.
- A new single city replaces prior cities ("Only in Apex" → ["Apex"]). "Compare A and B" sets both cities.
- "Of those, just X" narrows the current results: keep all prior filters and add/replace that field.
- Price: "around/about/near $X" → op "around"; "exactly/at $X" → "exactly"; "under/below/less than $X" → "under"; "over/above/more than $X" → "over"; "$X to $Y"/"between" → "between" with value2. $500K = 500000.
- Stories: "two-story" → 2, "one-story/ranch-style single level" → 1, "1.5-story" → 1.5.
- Styles must come from the allowed list. "townhomes"/"townhouses" → "Townhouse"; "condos" → "Condo"; "single-family detached"/"conventional" → "Conventional".
- built_min: keep the prior value unless the user asks about construction year; "any age"/"include older homes" → null; "new construction" → 2024.
- Sale dates must stay within ${SALE_WINDOW.from} to ${SALE_WINDOW.to} (YYYY-MM-DD) or be null (= full window).
- Put anything you cannot express (bedrooms, schools, garages, pools, neighborhoods, ZIP codes, future prices) in "unsupported" as a short phrase. Never guess a value for it.
- Output only the JSON object.`;

function toModelForm(f: Filters): ModelOut {
  return {
    cities: f.cities ?? [], styles: f.styles ?? [],
    price: f.priceMin === undefined && f.priceMax === undefined ? null
      : f.priceMin !== undefined && f.priceMax !== undefined ? { op: "between", value: f.priceMin, value2: f.priceMax }
      : f.priceMin !== undefined ? { op: "over", value: f.priceMin - 1, value2: null } : { op: "under", value: (f.priceMax as number) + 1, value2: null },
    stories: f.stories ?? null, sqft_min: f.sqftMin ?? null, sqft_max: f.sqftMax ?? null, baths_min: f.bathsMin ?? null, baths_max: f.bathsMax ?? null,
    acres_min: f.acresMin ?? null, acres_max: f.acresMax ?? null, built_min: f.builtMin === undefined ? DEFAULT_BUILT_MIN : f.builtMin,
    sold_from: f.soldFrom ?? null, sold_to: f.soldTo ?? null, unsupported: [],
  };
}

export type ParseResult =
  | { status: "ok"; filters: Filters; unsupported: string[] }
  | { status: "invalid"; message: string; problems: string[] }
  | { status: "unavailable"; message: string };

export async function parseSearch(
  input: { question: string; prior: Filters; cities: string[]; styles: string[] },
  opts: { onUsage?: OnUsage; fetchImpl?: typeof fetch } = {},
): Promise<ParseResult> {
  const question = input.question.trim().slice(0, 300);
  if (!question) return { status: "invalid", message: "Type a question first.", problems: [] };
  let out: ModelOut;
  try {
    out = await chatJSON<ModelOut>(
      {
        feature: "search", schemaName: "filter_state", schema: schema(input.cities, input.styles), system: SYSTEM,
        user: JSON.stringify({ question, prior_filters: toModelForm(input.prior), allowed_cities: input.cities, allowed_styles: input.styles }),
      },
      opts,
    );
  } catch (e) {
    if (e instanceof BudgetPause) return { status: "unavailable", message: "AI search is paused to protect the demo budget. Manual filters still work." };
    if (e instanceof AIUnavailable || e instanceof SyntaxError) return { status: "unavailable", message: "AI search is unavailable right now. Manual filters still work." };
    return { status: "unavailable", message: "AI search failed. Manual filters still work." };
  }
  return normalize(out, input.prior, { cities: input.cities, styles: input.styles });
}

/** Validate the typed model response and convert to app filters. Exported for offline tests. */
export function normalize(out: ModelOut, prior: Filters, allowed: { cities: string[]; styles: string[] }): ParseResult {
  const problems: string[] = [];
  const posOrNull = (v: unknown, name: string): number | undefined => {
    if (v === null || v === undefined) return undefined;
    if (typeof v !== "number" || !Number.isFinite(v) || v < 0) { problems.push(`Invalid ${name}`); return undefined; }
    return v;
  };
  const f: Filters = {};
  const cities = Array.isArray(out.cities) ? [...new Set(out.cities)] : [];
  if (cities.length > 2) problems.push("Compare at most two cities at a time");
  if (cities.length) f.cities = cities.slice(0, 2);
  const styles = Array.isArray(out.styles) ? [...new Set(out.styles)] : [];
  if (styles.length) f.styles = styles;
  if (out.price) {
    const v = posOrNull(out.price.value, "price");
    if (v !== undefined) {
      const ops: PriceOp[] = ["around", "exactly", "under", "over", "between"];
      if (!ops.includes(out.price.op)) problems.push("Invalid price phrase");
      else {
        const b = priceBounds(out.price.op, v, out.price.value2 ?? undefined);
        if (b.priceMin !== undefined) f.priceMin = b.priceMin;
        if (b.priceMax !== undefined) f.priceMax = b.priceMax;
        // keep the prior wording when the range is unchanged
        f.priceLabel = out.price.op === "between" && prior.priceMin === b.priceMin && prior.priceMax === b.priceMax && prior.priceLabel ? prior.priceLabel : b.priceLabel;
      }
    }
  }
  const set = <K extends keyof Filters>(k: K, v: number | undefined) => { if (v !== undefined) (f as Record<string, unknown>)[k] = v; };
  set("stories", posOrNull(out.stories, "stories"));
  set("sqftMin", posOrNull(out.sqft_min, "heated area")); set("sqftMax", posOrNull(out.sqft_max, "heated area"));
  set("bathsMin", posOrNull(out.baths_min, "bathrooms")); set("bathsMax", posOrNull(out.baths_max, "bathrooms"));
  set("acresMin", posOrNull(out.acres_min, "lot size")); set("acresMax", posOrNull(out.acres_max, "lot size"));
  f.builtMin = out.built_min === null ? null : Number.isInteger(out.built_min) ? out.built_min : DEFAULT_BUILT_MIN;
  if (prior.builtMax !== undefined && (f.builtMin === null || f.builtMin <= prior.builtMax)) f.builtMax = prior.builtMax;
  const date = (s: string | null) => (s && /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : undefined);
  if (date(out.sold_from) && out.sold_from !== SALE_WINDOW.from) f.soldFrom = out.sold_from!;
  if (date(out.sold_to) && out.sold_to !== SALE_WINDOW.to) f.soldTo = out.sold_to!;
  problems.push(...validate(f, allowed));
  if (problems.length) return { status: "invalid", message: "That question produced filters the app can't apply. Your current results are unchanged.", problems };
  const unsupported = Array.isArray(out.unsupported) ? out.unsupported.filter((s) => typeof s === "string").slice(0, 5).map((s) => s.slice(0, 80)) : [];
  return { status: "ok", filters: f, unsupported };
}
