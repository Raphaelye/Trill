"use client";

import { useCallback, useEffect, useId, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import {
  ArrowDownRight01Icon,
  ArrowUpRight01Icon,
  Image01Icon,
} from "@hugeicons/core-free-icons";
import { Icon } from "@/components/ui/Icon";
import { ACCEPTED_IMAGES, imageProblem, sizeLabel } from "@/lib/chart-image";
import { DIRECTION_LABEL, DIRECTIONS, type Direction } from "@/lib/domain/direction";
import { ROUTES } from "@/lib/routes";
import { setDraft } from "@/lib/signal-draft";
import { startAccountsForSignal } from "@/lib/app-data/accountActions";
import s from "./NewSignalPlate.module.css";

interface Chosen {
  file: File;
  url: string;
  name: string;
  size: string;
}

/** The paste shortcut's modifier never changes during a visit, so there is nothing to subscribe to. */
const noSubscribe = () => () => {};
const pasteKeyOnClient = () => (/Mac|iPhone|iPad/.test(navigator.platform) ? "⌘" : "Ctrl");

/**
 * The New signal launch plate (design canvas, Main and Phone): pick Long or Short, then paste,
 * drop or choose the chart. "Read levels" hands the chart to the confirmation screen.
 */
export function NewSignalPlate({
  title,
  note,
  usage,
  blocked,
  className,
}: {
  title: string;
  /** Desktop footer line. */
  note: string;
  /** Phone footer line: the plan's signal allowance. */
  usage?: string;
  /** Shown in place of the chart zone when the trader can't send signals at all. */
  blocked?: ReactNode;
  className?: string;
}) {
  const titleId = useId();
  const hintId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const [direction, setDirection] = useState<Direction>("long");
  const [chosen, setChosen] = useState<Chosen | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const pasteKey = useSyncExternalStore(noSubscribe, pasteKeyOnClient, () => "Ctrl");
  const router = useRouter();

  const accept = useCallback((file: File) => {
    const problem = imageProblem(file);
    setError(problem);
    if (problem) return;
    // The effect below revokes the previous preview URL once this one replaces it.
    setChosen({ file, url: URL.createObjectURL(file), name: file.name || "Pasted image", size: sizeLabel(file.size) });
  }, []);

  const open = !blocked;
  useEffect(() => {
    if (!open) return;
    const onPaste = (event: ClipboardEvent) => {
      const file = Array.from(event.clipboardData?.files ?? []).find((f) => f.type.startsWith("image/"));
      if (!file) return;
      event.preventDefault();
      accept(file);
    };
    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
  }, [accept, open]);

  useEffect(() => () => {
    if (chosen) URL.revokeObjectURL(chosen.url);
  }, [chosen]);

  const word = DIRECTION_LABEL[direction];

  if (blocked) {
    return (
      <section className={`${s.plate} ${className ?? ""}`} aria-labelledby={titleId}>
        <div className={s.head}>
          <h2 id={titleId} className={s.title}>
            {title}
          </h2>
        </div>
        <div className={s.zone}>{blocked}</div>
      </section>
    );
  }

  return (
    <section className={`${s.plate} ${className ?? ""}`} aria-labelledby={titleId}>
      <div className={s.head}>
        <h2 id={titleId} className={s.title}>
          {title}
        </h2>
        <div role="group" aria-label="Direction" className={s.segment}>
          {DIRECTIONS.map((d) => (
            <button
              key={d}
              type="button"
              aria-pressed={direction === d}
              className={s.segmentButton}
              onClick={() => setDirection(d)}
            >
              <Icon icon={d === "long" ? ArrowUpRight01Icon : ArrowDownRight01Icon} size={16} strokeWidth={2.2} />
              {DIRECTION_LABEL[d]}
            </button>
          ))}
        </div>
      </div>

      <div
        className={`${s.zone} ${dragging ? s.zoneOver : ""}`}
        onDragOver={(event) => {
          event.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(event) => {
          event.preventDefault();
          setDragging(false);
          const file = event.dataTransfer.files[0];
          if (file) accept(file);
        }}
      >
        <input
          ref={inputRef}
          type="file"
          accept={ACCEPTED_IMAGES.join(",")}
          className="sr-only"
          tabIndex={-1}
          aria-hidden="true"
          onChange={(event) => {
            const file = event.target.files?.[0];
            if (file) accept(file);
            event.target.value = "";
          }}
        />

        {chosen ? (
          <div className={s.chosen}>
            {/* A local object URL of the user's own file; next/image can't optimise it. */}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={chosen.url} alt={`Your ${word} chart`} className={s.preview} />
            <p className={s.fileLine}>
              <span className={s.fileName}>{chosen.name}</span> · {chosen.size} · {word}
            </p>
            <div className={s.chosenActions}>
              <button
                type="button"
                className={s.primary}
                onClick={() => {
                  setDraft(direction, chosen.file);
                  // The signal has begun: idle accounts start now, so they're online by the time
                  // the levels are checked (PRD §6.2). Not awaited; the screen watches them come up.
                  void startAccountsForSignal().catch(() => undefined);
                  router.push(ROUTES.confirmSignal);
                }}
              >
                Read levels
              </button>
              <button type="button" className={s.secondary} onClick={() => inputRef.current?.click()}>
                Change image
              </button>
            </div>
          </div>
        ) : (
          <>
            <span className={s.zoneIcon} aria-hidden="true">
              <Icon icon={Image01Icon} size={26} />
            </span>
            <p className={s.zoneTitle}>
              <span className={s.desktopOnly}>Paste your {word} chart</span>
              <span className={s.phoneOnly}>Add your {word} chart</span>
            </p>
            <p className={s.zoneHint} id={hintId}>
              <span className={s.desktopOnly}>
                Press <kbd>{pasteKey}</kbd> <kbd>V</kbd> or drop an image here
              </span>
              <span className={s.phoneOnly}>Choose a screenshot, or paste one you copied.</span>
            </p>
            <button
              type="button"
              className={s.choose}
              aria-describedby={hintId}
              onClick={() => inputRef.current?.click()}
            >
              <span className={s.desktopOnly}>Choose image</span>
              <span className={s.phoneOnly}>Choose screenshot</span>
            </button>
            <p className={s.limits}>PNG, JPG or WebP, up to 10 MB</p>
          </>
        )}
        {error && (
          <p className={s.error} role="alert">
            {error}
          </p>
        )}
      </div>

      <p className={`${s.footer} ${usage ? s.desktopOnly : ""}`}>{note}</p>
      {usage && <p className={`${s.footer} ${s.phoneOnly}`}>{usage}</p>}
    </section>
  );
}
