import { auth } from "@clerk/nextjs/server";
import { getTradableSymbols } from "@/lib/app-data/queries";
import type { ParseState } from "@/lib/app-data/types";
import { imageProblem } from "@/lib/chart-image";
import { readChart } from "@/lib/chart-reader/read";
import { DIRECTIONS, type Direction } from "@/lib/domain/direction";
import { TRIAL_ENDED } from "@/lib/app-data/derive";
import { trialEnded } from "@/lib/app-data/trial";
import { ensureUser } from "@/lib/app-data/users";
import { hasDatabase } from "@/lib/db";
import { takeToken } from "@/lib/rate-limit";

/**
 * POST /api/chart/read: a chart image and its direction in, the levels read from it out
 * (PRD §6.5). Every answer is a ParseState the confirmation screen can show, so a failure here
 * always lands the trader on manual entry, never on an error page.
 *
 * The image is read and dropped. TODO(backend): store it privately first and link it to the
 * draft signal (PRD §6.4, §12), and keep `rawParse` as the signal's raw_parse.
 */

/** Generous for real use (a Premium trader sends at most 10 signals a day), tight for a flood. */
const READS_PER_WINDOW = 12;
const WINDOW_MS = 10 * 60 * 1000;

function answer(parse: ParseState, status = 200, rawParse: unknown = null) {
  return Response.json({ parse, rawParse }, { status });
}

export async function POST(request: Request) {
  const { userId } = await auth();
  if (!userId) {
    return answer({ status: "unavailable", message: "Your session has ended. Log in again to read charts." }, 401);
  }
  if (!takeToken(`chart-read:${userId}`, READS_PER_WINDOW, WINDOW_MS)) {
    return answer({ status: "unavailable", message: "That's a lot of charts in a few minutes. Try again shortly." }, 429);
  }
  // Every read is paid for, and a signal from this chart would be refused anyway.
  if (hasDatabase() && trialEnded(await ensureUser(userId), new Date())) {
    return answer({ status: "unavailable", message: TRIAL_ENDED }, 403);
  }

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return answer({ status: "unavailable", message: "The image didn't arrive." }, 400);
  }
  const image = form.get("image");
  const direction = form.get("direction");
  if (!(image instanceof File) || !DIRECTIONS.includes(direction as Direction)) {
    return answer({ status: "unavailable", message: "The image didn't arrive." }, 400);
  }
  const problem = imageProblem(image);
  if (problem) return answer({ status: "unavailable", message: problem }, 400);

  const outcome = await readChart({
    image: new Uint8Array(await image.arrayBuffer()),
    mimeType: image.type,
    direction: direction as Direction,
    symbols: await getTradableSymbols(),
    signal: request.signal,
  });
  return answer(outcome.parse, 200, outcome.raw);
}
