import "server-only";
import OpenAI from "openai";
import type { ImageDetail } from "openai/resources/responses/responses";
import type { ReasoningEffort } from "openai/resources/shared";
import type { ParseState } from "@/lib/app-data/types";
import type { Direction } from "@/lib/domain/direction";
import { answerSchema, checkAnswer, readerInstructions } from "./answer";

/**
 * Reads Entry, SL, TP and the symbol off a chart screenshot with an OpenAI vision model
 * (PRD §6.5, §11). The answer is constrained to a strict JSON schema; a malformed answer is
 * retried once, and anything else that goes wrong falls back to manual entry (§9.1).
 *
 * Model and settings can be changed without code: OPENAI_CHART_MODEL, OPENAI_CHART_EFFORT.
 */

/**
 * Chosen 2026-12-01 from a comparison on the sample charts (clean, mirrored labels, half
 * resolution, a missing SL label, a non-chart image): gpt-6.2-sol, 6.1-terra, 5.6-luna, 6-luna and
 * 5.4-mini read all five exactly; 5.4-nano lost Entry and TP when the SL label was missing. The
 * strongest of those, since a wrong digit costs far more than the read: about $0.003–0.005 a
 * chart and 4 s. Re-run `OPENAI_LIVE=1 npx vitest run chart-reader` before changing it.
 */
export const DEFAULT_CHART_MODEL = "gpt-6.2-sol";
export const DEFAULT_CHART_EFFORT: ReasoningEffort = "low";

export interface ReadSettings {
  model: string;
  effort: ReasoningEffort;
  /** "original" keeps the screenshot's own resolution, so small price labels stay legible. */
  detail: ImageDetail;
}

export function chartReaderSettings(): ReadSettings {
  return {
    model: process.env.OPENAI_CHART_MODEL || DEFAULT_CHART_MODEL,
    effort: (process.env.OPENAI_CHART_EFFORT as ReasoningEffort | undefined) || DEFAULT_CHART_EFFORT,
    detail: "original",
  };
}

export interface ReadOutcome {
  parse: ParseState;
  /** The model's JSON exactly as returned, kept as the signal's raw_parse (PRD §6.5, §15). */
  raw: unknown;
  model: string;
  attempts: number;
  ms: number;
  usage: { input: number; output: number; reasoning: number } | null;
}

let client: OpenAI | null = null;
function openai(): OpenAI {
  // One retry on network errors, rate limits and 5xx; a typical read is well under 10 s.
  client ??= new OpenAI({ timeout: 30_000, maxRetries: 1 });
  return client;
}

const UNAVAILABLE: ParseState = { status: "unavailable" };

export async function readChart(input: {
  image: Uint8Array;
  mimeType: string;
  direction: Direction;
  /** Symbols the trader's accounts trade; the model must pick one of these or none. */
  symbols: readonly string[];
  signal?: AbortSignal;
  settings?: ReadSettings;
}): Promise<ReadOutcome> {
  const settings = input.settings ?? chartReaderSettings();
  const started = Date.now();
  const outcome = (parse: ParseState, raw: unknown, attempts: number, usage: ReadOutcome["usage"]): ReadOutcome => {
    const result = { parse, raw, model: settings.model, attempts, ms: Date.now() - started, usage };
    // Structured log for cost and accuracy tracking; never the image or the trader's identity.
    console.info(
      JSON.stringify({
        event: "chart_read",
        status: parse.status,
        model: settings.model,
        attempts,
        ms: result.ms,
        input_tokens: usage?.input ?? null,
        output_tokens: usage?.output ?? null,
        reasoning_tokens: usage?.reasoning ?? null,
      }),
    );
    return result;
  };

  if (!process.env.OPENAI_API_KEY) return outcome(UNAVAILABLE, null, 0, null);

  const imageUrl = `data:${input.mimeType};base64,${Buffer.from(input.image).toString("base64")}`;
  let raw: unknown = null;
  const usage = { input: 0, output: 0, reasoning: 0 };

  for (let attempt = 1; attempt <= 2; attempt++) {
    try {
      const response = await openai().responses.create(
        {
          model: settings.model,
          reasoning: settings.effort ? { effort: settings.effort } : undefined,
          max_output_tokens: 4_000,
          instructions: readerInstructions(input.direction, input.symbols),
          input: [
            {
              role: "user",
              content: [
                { type: "input_text", text: "Read the position box on this chart." },
                { type: "input_image", image_url: imageUrl, detail: settings.detail },
              ],
            },
          ],
          text: {
            format: { type: "json_schema", name: "chart_levels", strict: true, schema: answerSchema(input.symbols) },
          },
          store: false,
        },
        { signal: input.signal },
      );
      usage.input += response.usage?.input_tokens ?? 0;
      usage.output += response.usage?.output_tokens ?? 0;
      usage.reasoning += response.usage?.output_tokens_details?.reasoning_tokens ?? 0;

      // A refusal or a cut-off answer has no usable JSON: treated as malformed and retried once.
      try {
        raw = JSON.parse(response.output_text);
      } catch {
        raw = response.output_text || null;
        continue;
      }
      const checked = checkAnswer(raw, input.symbols);
      if (checked.ok) return outcome(checked.parse, raw, attempt, usage);
    } catch (error) {
      if (input.signal?.aborted) throw error;
      // The SDK already retried transient failures; an API error now means manual entry.
      console.error(
        JSON.stringify({
          event: "chart_read_error",
          model: settings.model,
          attempt,
          status: error instanceof OpenAI.APIError ? error.status : null,
          message: error instanceof Error ? error.message.slice(0, 300) : String(error),
        }),
      );
      return outcome(UNAVAILABLE, raw, attempt, usage);
    }
  }
  return outcome(UNAVAILABLE, raw, 2, usage);
}
