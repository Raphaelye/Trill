import Image, { type ImageProps } from "next/image";
import { BRAND_MARK } from "@/lib/brand";

type Props = Omit<ImageProps, "src" | "width" | "height" | "alt"> & {
  /** Leave empty when a visible wordmark or an aria-label already names the link. */
  alt?: string;
};

/** The Trill mark (T with two candles). Pair it with the live-text wordmark, never an image of text. */
export function BrandMark({ alt = "", ...props }: Props) {
  return (
    <Image
      src={BRAND_MARK.src}
      width={BRAND_MARK.width}
      height={BRAND_MARK.height}
      alt={alt}
      {...props}
    />
  );
}
