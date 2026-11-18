import Image from "next/image";
import { useId } from "react";
import s from "./heroPhone.module.css";
import { cx } from "./cssVars";
import {
  CHART,
  DATASETS,
  formatTag,
  LEVEL_ORDER,
  type Direction,
  type LevelKey,
} from "./heroPhone.data";

const DIRECTIONS: readonly Direction[] = ["short", "long"];

const TAG_TONE: Record<LevelKey, { bg: string; fg: string }> = {
  sl: { bg: "#b42835", fg: "#ffffff" },
  entry: { bg: "#808080", fg: "#ffffff" },
  tp: { bg: "#ffffff", fg: "#000000" },
};

/** Card display width is at most ~226 CSS px (the upload pose). */
const CHART_SIZES = "(max-width: 1023px) 56vw, 232px";

interface ChartFaceProps {
  direction: Direction;
  /** data-hp prefix: "card" for the in-screen card, "flyer" for the flying copy. */
  prefix: "card" | "flyer";
  /** Scan line, box glow and target markers. Only the in-screen card has them. */
  withOverlays: boolean;
}

/** The chart screenshot with live price tags drawn over the tags baked into the image. */
export function ChartFace({ direction, prefix, withOverlays }: ChartFaceProps) {
  const gradientId = useId();
  const { tag } = CHART;

  return (
    <div className={s.cardFace}>
      {DIRECTIONS.map((dir) => (
        <Image
          key={dir}
          className={s.chartImg}
          src={DATASETS[dir].image.src}
          width={DATASETS[dir].image.width}
          height={DATASETS[dir].image.height}
          sizes={CHART_SIZES}
          alt=""
          loading="eager"
          draggable={false}
          data-hp={`${prefix}Img-${dir}`}
          data-active={dir === direction}
        />
      ))}

      <svg
        className={s.chartSvg}
        viewBox={`0 0 ${CHART.width} ${CHART.height}`}
        preserveAspectRatio="none"
        aria-hidden="true"
      >
        {withOverlays && (
          <defs>
            <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor="#22b8e0" stopOpacity="0" />
              <stop offset="1" stopColor="#22b8e0" stopOpacity="0.38" />
            </linearGradient>
          </defs>
        )}

        {withOverlays &&
          DIRECTIONS.map((dir) => {
            const { box } = DATASETS[dir];
            return (
              <rect
                key={dir}
                className={s.hidden}
                data-hp={`boxGlow-${dir}`}
                x={CHART.box.x0}
                y={box.y0}
                width={CHART.box.x1 - CHART.box.x0}
                height={box.y1 - box.y0}
                fill="#ffffff"
              />
            );
          })}

        {DIRECTIONS.map((dir) => (
          <g
            key={dir}
            className={s.chartTags}
            data-hp={`${prefix}Tags-${dir}`}
            data-active={dir === direction}
          >
            {LEVEL_ORDER.map((level) => {
              const y = DATASETS[dir].lineY[level];
              const tone = TAG_TONE[level];
              return (
                <g key={level}>
                  <rect
                    x={tag.x}
                    y={y - tag.height / 2}
                    width={tag.width}
                    height={tag.height}
                    rx={tag.radius}
                    fill={tone.bg}
                  />
                  <text
                    className={s.tagText}
                    x={tag.x + tag.width / 2}
                    y={y + tag.fontSize * 0.36}
                    fill={tone.fg}
                    fontSize={tag.fontSize}
                    textAnchor="middle"
                  >
                    {formatTag(DATASETS[dir].values[level])}
                  </text>
                </g>
              );
            })}
          </g>
        ))}

        {withOverlays && (
          <>
            <g transform={`translate(${CHART.markerX} 0)`}>
              {LEVEL_ORDER.map((level) => (
                <g
                  key={level}
                  data-hp={`marker-${level}`}
                  transform={`translate(0 ${DATASETS[direction].lineY[level]})`}
                >
                  <circle className={cx(s.markerRing, s.hidden)} data-hp={`markerRing-${level}`} r="16" />
                  <circle className={cx(s.markerDot, s.hidden)} data-hp={`markerDot-${level}`} r="16" />
                </g>
              ))}
            </g>

            <g className={s.hidden} data-hp="scan">
              <rect x="0" y="-170" width={CHART.width} height="170" fill={`url(#${gradientId})`} />
              <rect x="0" y="-15" width={CHART.width} height="30" fill="#22b8e0" opacity="0.28" />
              <rect x="0" y="-4" width={CHART.width} height="8" fill="#7fe0fa" />
            </g>
          </>
        )}
      </svg>
    </div>
  );
}

/** The in-screen chart card. Layers: pose (x, y, scale) → squash → flip → face. */
export function ChartCard({ direction }: { direction: Direction }) {
  return (
    <div className={s.cardPose} data-hp="cardPose">
      <div className={s.cardSquash} data-hp="cardSquash">
        <div className={cx(s.cardShadow, s.hidden)} data-hp="cardShadow" />
        <div className={s.layer} data-hp="cardFlip">
          <ChartFace direction={direction} prefix="card" withOverlays />
          <div className={cx(s.cardFlash, s.hidden)} data-hp="cardFlash" />
        </div>
        <span className={cx(s.bracket, s.bracketTL, s.hidden)} data-hp="bracket" />
        <span className={cx(s.bracket, s.bracketTR, s.hidden)} data-hp="bracket" />
        <span className={cx(s.bracket, s.bracketBL, s.hidden)} data-hp="bracket" />
        <span className={cx(s.bracket, s.bracketBR, s.hidden)} data-hp="bracket" />
      </div>
    </div>
  );
}
