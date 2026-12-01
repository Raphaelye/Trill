import { useSyncExternalStore } from "react";
import type { ParseState } from "@/lib/app-data/types";
import type { Direction } from "@/lib/domain/direction";
import { ROUTES } from "@/lib/routes";

/**
 * The chart a trader picked on New signal, carried to the confirmation screen inside the browser,
 * with the chart reader's answer once it lands. Written only from event handlers, so the server's
 * copy of this module stays empty and a fresh page load starts empty too: a reload of the
 * confirmation screen loses the chart.
 *
 * Reading starts the moment the chart is handed over, not from an effect, so it runs once per
 * chart (React's development double-mount doesn't pay for a second read).
 *
 * TODO(backend): upload the image to private storage first (PRD §6.4) and open the confirmation
 * screen for that stored draft, so a reload keeps it.
 */
export interface StoredDraft {
  /** Changes whenever the chart is replaced, so the form can start over. */
  id: number;
  direction: Direction;
  file: File;
  /** Object URL of `file`; revoked when the draft is replaced or cleared. */
  url: string;
  parse: ParseState;
  /** The reader's JSON as returned, to be stored as the signal's raw_parse. */
  rawParse: unknown;
}

let current: StoredDraft | null = null;
let reading: AbortController | null = null;
let nextId = 1;
const listeners = new Set<() => void>();

function emit() {
  for (const listener of listeners) listener();
}

/** Over this, the image is re-encoded before upload: the request body passes the proxy's 10 MB buffer. */
const SHRINK_ABOVE_BYTES = 8 * 1024 * 1024;
/** Long side after shrinking: still sharp enough for "original" detail to read small price labels. */
const SHRINK_TO_PX = 4000;

async function forUpload(file: File): Promise<Blob> {
  if (file.size <= SHRINK_ABOVE_BYTES) return file;
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, SHRINK_TO_PX / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext("2d")?.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.92));
  return blob ?? file;
}

const PARSE_STATUSES = new Set(["reading", "read", "no_box", "unavailable"]);

function isParseState(value: unknown): value is ParseState {
  return typeof value === "object" && value !== null && PARSE_STATUSES.has((value as { status?: string }).status ?? "");
}

function settle(id: number, parse: ParseState, rawParse: unknown) {
  if (current?.id !== id) return;
  current = { ...current, parse, rawParse };
  emit();
}

async function read(draft: StoredDraft, controller: AbortController) {
  let parse: ParseState = { status: "unavailable" };
  let rawParse: unknown = null;
  try {
    const body = new FormData();
    body.set("direction", draft.direction);
    body.set("image", await forUpload(draft.file), draft.file.name || "chart");
    const response = await fetch(ROUTES.apiChartRead, { method: "POST", body, signal: controller.signal });
    const json: unknown = await response.json().catch(() => null);
    if (json && typeof json === "object" && isParseState((json as { parse?: unknown }).parse)) {
      parse = (json as { parse: ParseState }).parse;
      rawParse = (json as { rawParse?: unknown }).rawParse ?? null;
    }
  } catch {
    if (controller.signal.aborted) return;
  }
  settle(draft.id, parse, rawParse);
}

function stopReading() {
  reading?.abort();
  reading = null;
}

/** Hand a chart over and start reading it. */
export function setDraft(direction: Direction, file: File) {
  stopReading();
  if (current) URL.revokeObjectURL(current.url);
  const draft: StoredDraft = {
    id: nextId++,
    direction,
    file,
    url: URL.createObjectURL(file),
    parse: { status: "reading" },
    rawParse: null,
  };
  current = draft;
  emit();
  reading = new AbortController();
  void read(draft, reading);
}

export function clearDraft() {
  stopReading();
  if (!current) return;
  URL.revokeObjectURL(current.url);
  current = null;
  emit();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function useDraft(): StoredDraft | null {
  return useSyncExternalStore(
    subscribe,
    () => current,
    () => null,
  );
}
