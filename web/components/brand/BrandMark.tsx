import Image, { type ImageProps } from "next/image";
import { BRAND_MARK, BRAND_MARK_LIGHT } from "@/lib/brand";

type Props = Omit<ImageProps, "src" | "width" | "height" | "alt"> & {
  /** Leave empty when a visible wordmark or an aria-label already names the link. */
  alt?: string;
  /** "light" draws the T in ivory, for dark grounds. */
  tone?: "dark" | "light";
};

/** The Trill mark (T with two candles). Pair it with the live-text wordmark, never an image of text. */
export function BrandMark({ alt = "", tone = "dark", ...props }: Props) {
  const mark = tone === "light" ? BRAND_MARK_LIGHT : BRAND_MARK;
  return <Image src={mark.src} width={mark.width} height={mark.height} alt={alt} {...props} />;
}
