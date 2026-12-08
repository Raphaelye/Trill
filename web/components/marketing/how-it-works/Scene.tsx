import Image from "next/image";
import type { CSSProperties } from "react";
import { CheckIcon, FilledIcon, ImageIcon, PencilIcon } from "@/components/marketing/hero-phone/icons";
import { LotRoller } from "./LotRoller";
import s from "./HowItWorks.module.css";
import {
  ANCHORS,
  CARDS,
  COPY,
  POSES,
  SLAB,
  TRADE,
  formatCash,
  formatLots,
  formatPrice,
  formatRisk,
  type Point3,
  type Pose,
  type Sizing,
} from "./howItWorks.data";

/** Inline custom properties: vars({ x: 1 }) → { "--x": 1 }. */
function vars(values: Record<string, number | string>): CSSProperties {
  const style: Record<string, number | string> = {};
  for (const [key, value] of Object.entries(values)) style[`--${key}`] = value;
  return style as CSSProperties;
}

/** A pose as prefixed custom properties; the CSS picks the set for the layout and mode. */
function poseVars(prefix: string, pose: Pose) {
  return vars({
    [`${prefix}-ax`]: pose.ax,
    [`${prefix}-ay`]: pose.ay,
    [`${prefix}-az`]: pose.az,
    [`${prefix}-cx`]: pose.cx,
    [`${prefix}-cy`]: pose.cy,
    [`${prefix}-cs`]: pose.cs,
    [`${prefix}-lift`]: pose.lift,
  });
}

/** Desktop and phone resting positions of a camera-space element. */
function camVars(desktop: Point3, phone: Point3) {
  return vars({ dx: desktop.x, dy: desktop.y, dz: desktop.z, mx: phone.x, my: phone.y, mz: phone.z });
}

/** Edge slices under the chart face, darkest at the back, so the slab reads as solid. */
const SLAB_SLICES = ["#262a34", "#1d2029", "#181b23", "#13161d", "#0f1218", "#0b0d12", "#07080b"];
/** Under the lifted box: stop-zone red and target-zone grey, each darkening with depth. */
const BOX_SLICES = [
  { red: "#471925", grey: "#383b42" },
  { red: "#3d1520", grey: "#2f3238" },
  { red: "#33111a", grey: "#272a30" },
  { red: "#2a0d13", grey: "#202227" },
];

export interface SceneProps {
  stop: number;
  stopZone: number;
  rr: number;
  sizings: readonly Sizing[];
  executeCount: number;
}

/**
 * The 3D stage in CSS 3D space. Server-rendered at its final pose (C); howItWorks.motion.ts
 * scrubs it from pose A to C with the scroll.
 *
 * Two layers share this one camera. The chart slab and the position box are drawn here in CSS,
 * and howItWorks.gl.ts redraws them in WebGL (lit glass, metal and acrylic) under this layer
 * once it loads; the viewport's data-gl="on" then hides the CSS copies. The labels, cards and
 * Execute pill are always this HTML, so their text stays crisp and the stop control stays live.
 */
export function Scene({ stop, stopZone, rr, sizings, executeCount }: SceneProps) {
  const edited = stop !== TRADE.stopLoss;
  const box = SLAB.box;
  const { left, right, centreX, gap, entryY, tpY, direction } = ANCHORS;

  return (
    <div className={s.scene} data-hiw="scene">
      <div
        className={s.tilt}
        data-hiw="tilt"
        style={vars({
          ox: CARDS.desktop.origin.x,
          oy: CARDS.desktop.origin.y,
          oz: CARDS.desktop.origin.z,
          omx: CARDS.phone.origin.x,
          omy: CARDS.phone.origin.y,
          omz: CARDS.phone.origin.z,
        })}
      >
        <div
          className={s.world}
          data-hiw="world"
          style={{
            ...poseVars("cd", POSES.desktop.C),
            ...poseVars("cm", POSES.phone.C),
            ...poseVars("ad", POSES.desktop.A),
            ...poseVars("am", POSES.phone.A),
            ...vars({ slw: stopZone.toFixed(2) }),
          }}
        >
          <div className={s.floor} style={vars({ sw: SLAB.width, sh: SLAB.height })} />

          <div
            className={s.slab}
            style={vars({ sw: SLAB.width, sh: SLAB.height, bl: box.left, bw: box.width, by: box.entryY, th: box.targetHeight })}
          >
            {SLAB_SLICES.map((c, i) => (
              <div key={c} className={s.slice} style={vars({ i: i + 1, c })} />
            ))}
            <Image
              className={s.face}
              src="/hero/chart-short.jpg"
              width={749}
              height={1294}
              sizes="(max-width: 1023px) 70vw, 400px"
              alt=""
              draggable={false}
            />
            <div className={s.liftShadow} data-hiw="liftShadow" />

            <div className={s.box}>
              {BOX_SLICES.map((c, i) => (
                <div key={c.red} className={s.boxLayer} style={vars({ i: BOX_SLICES.length - i, r: c.red, g: c.grey })}>
                  <div className={s.red} />
                  <div className={s.grey} />
                </div>
              ))}
              <div className={`${s.boxLayer} ${s.boxTop}`} style={vars({ i: 0 })}>
                <div className={s.red} />
                <div className={s.grey} />
                <div className={s.entryLine} />
              </div>
            </div>
          </div>

          {/* Billboards: anchored to points on the chart, always facing the viewer. */}
          <div className={`${s.bb} ${s.ui}`} style={vars({ x: 0, y: -40, z: 24 })}>
            <div className={s.aC}>
              <div className={`${s.pop} ${s.hintPop}`} data-hiw="hint">
                <div className={s.hint}>
                  <ImageIcon className={s.hintIcon} />
                  <span>{COPY.pasteHint}</span>
                  <span className={s.keys}>
                    {COPY.pasteKeys.map((key) => (
                      <kbd key={key} className={s.key}>
                        {key}
                      </kbd>
                    ))}
                  </span>
                </div>
              </div>
            </div>
          </div>

          <div className={`${s.bb} ${s.ui}`} style={vars({ x: direction.x, y: direction.y, z: direction.z })}>
            <div className={s.aBL}>
              <div className={`${s.pop} ${s.dirPop}`} data-hiw="direction">
                <div className={s.seg}>
                  <span>Long</span>
                  <span className={s.segOn}>Short</span>
                </div>
              </div>
            </div>
          </div>

          <div className={`${s.bb} ${s.ui}`} style={{ ...vars({ x: centreX, z: "var(--lift)" }), "--y": `calc(${entryY - gap} - var(--slw))` } as CSSProperties}>
            <div className={s.aT}>
              <div className={`${s.pop} ${s.levelPop}`} data-hiw="level">
                <div className={s.pill}>
                  <span>SL {formatPrice(stop)}</span>
                  {edited ? <PencilIcon className={s.pillIcon} /> : <span className={`${s.dot} ${s.dotLoss}`} />}
                </div>
              </div>
            </div>
          </div>
          <div className={`${s.bb} ${s.ui}`} style={vars({ x: left - gap, y: entryY, z: "var(--lift)" })}>
            <div className={s.aR}>
              <div className={`${s.pop} ${s.levelPop}`} data-hiw="level">
                <div className={s.pill}>
                  <span>Entry {formatPrice(TRADE.entry)}</span>
                </div>
              </div>
            </div>
          </div>
          <div className={`${s.bb} ${s.ui}`} style={vars({ x: centreX, y: tpY + gap, z: "var(--lift)" })}>
            <div className={s.aU}>
              <div className={`${s.pop} ${s.levelPop}`} data-hiw="level">
                <div className={s.pill}>
                  <span>TP {formatPrice(TRADE.takeProfit)}</span>
                  <span className={`${s.dot} ${s.dotProfit}`} />
                </div>
              </div>
            </div>
          </div>
          <div className={`${s.bb} ${s.ui}`} style={vars({ x: right + gap, y: 10, z: "var(--lift)" })}>
            <div className={s.aL}>
              <div className={`${s.pop} ${s.rrPop}`} data-hiw="rr">
                <div className={`${s.pill} ${s.pillDark}`}>
                  <span>R:R 1 : {rr.toFixed(2)}</span>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Camera space: the accounts fan out toward the viewer. */}
        {sizings.map((sizing, i) => (
          <div
            key={sizing.account.id}
            className={`${s.cam} ${s.camCard} ${s.ui}`}
            data-hiw="card"
            style={camVars(CARDS.desktop.cards[i], CARDS.phone.cards[i])}
          >
            <div className={s.aC}>
              <div className={`${s.pop} ${s.cardPop}`} data-hiw="cardPop">
                <AccountCard sizing={sizing} />
              </div>
            </div>
          </div>
        ))}
        <div className={`${s.cam} ${s.ui}`} data-hiw="execute" style={camVars(CARDS.desktop.execute, CARDS.phone.execute)}>
          <div className={s.aC}>
            <div className={`${s.pop} ${s.executePop}`} data-hiw="executePop">
              {/* Execute and Placed share one cell and crossfade, so the pill never changes size. */}
              <div className={s.execute}>
                <span className={s.executeLabel} data-hiw="executeLabel">
                  Execute on {executeCount} account{executeCount === 1 ? "" : "s"}
                </span>
                <span className={s.placedLabel} data-hiw="placedLabel">
                  <CheckIcon className={s.placedIcon} strokeWidth={2.6} />
                  Placed on {executeCount} account{executeCount === 1 ? "" : "s"}
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

function AccountCard({ sizing }: { sizing: Sizing }) {
  const { account, eligible, lots, riskCents } = sizing;
  return (
    <div className={s.card} data-eligible={eligible}>
      <div className={s.cardName}>{account.name}</div>
      <span className={s.cardCheck}>
        <CheckIcon strokeWidth={2.4} />
      </span>
      <div className={s.cardStates}>
        <div className={s.cardReady}>
          <div className={s.cardLots}>
            <LotRoller value={formatLots(lots)} /> lots
          </div>
          {/* Risk, then Filled once the trade is placed (step 5); both in one cell. */}
          <div className={s.cardMetaStates}>
            <div className={`${s.cardMeta} ${s.cardRisk}`} data-hiw="cardRisk">
              Risk {formatRisk(account.riskBps)} · {formatCash(riskCents)}
            </div>
            <div className={`${s.cardMeta} ${s.cardFilled}`} data-hiw="cardFilled">
              <FilledIcon className={s.filledIcon} />
              {COPY.filled}
            </div>
          </div>
        </div>
        <div className={s.cardSkipped}>
          <div className={s.cardLots}>{COPY.skipped}</div>
          <div className={s.cardMeta}>{COPY.skipReason}</div>
        </div>
      </div>
    </div>
  );
}
