/**
 * What counts as a usable chart image (PRD §6.4, §9.1), shared by the upload controls and the
 * chart-reading endpoint, so the browser and the server apply the same rules.
 */
export const ACCEPTED_IMAGES = ["image/png", "image/jpeg", "image/webp"];
export const MAX_IMAGE_BYTES = 10 * 1024 * 1024;

export function sizeLabel(bytes: number): string {
  return bytes >= 1024 * 1024 ? `${(bytes / (1024 * 1024)).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

/** Why a file can't be used as a chart, or null when it can. */
export function imageProblem(file: { type: string; size: number }): string | null {
  if (!ACCEPTED_IMAGES.includes(file.type)) return "That file isn't a PNG, JPG or WebP image.";
  if (file.size > MAX_IMAGE_BYTES) return `That image is ${sizeLabel(file.size)}. The limit is 10 MB.`;
  return null;
}
