"use client";

import { useCallback, useEffect, useId, useRef, useState, useSyncExternalStore } from "react";
import {
  ArrowDownRight01Icon,
  ArrowUpRight01Icon,
  Image01Icon,
} from "@hugeicons/core-free-icons";
import { usePendingBackend } from "@/components/app-shell/PendingBackend";
import { Icon } from "@/components/ui/Icon";
import { DIRECTION_LABEL, DIRECTIONS, type Direction } from "@/lib/domain/direction";
import s from "./NewSignalPlate.module.css";

const ACCEPTED = ["image/png", "image/jpeg", "image/webp"];
const MAX_BYTES = 10 * 1024 * 1024;

interface Chosen {
  url: string;
  name: string;
  size: string;
}

/** The paste shortcut's modifier never changes during a visit, so there is nothing to subscribe to. */
const noSubscribe = () => () => {};
const pasteKeyOnClient = () => (/Mac|iPhone|iPad/.test(navigator.platform) ? "⌘" : "Ctrl");

function sizeLabel(bytes: number): string {
  return bytes >= 1024 * 1024 ? `${(bytes / (1024 * 1024)).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

/**
 * The New signal launch plate (design canvas, Main and Phone): pick Long or Short, then paste,
 * drop or choose the chart. The image stays in the browser; reading its levels needs the backend
 * (PRD §6.5), so "Read levels" only says so for now.
 */
export function NewSignalPlate({
  title,
  note,
  usage,
  className,
}: {
  title: string;
  /** Desktop footer line. */
  note: string;
  /** Phone footer line: the plan's signal allowance. */
  usage?: string;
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
  const notify = usePendingBackend();

  const accept = useCallback((file: File) => {
    if (!ACCEPTED.includes(file.type)) {
      setError("That file isn't a PNG, JPG or WebP image.");
      return;
    }
    if (file.size > MAX_BYTES) {
      setError(`That image is ${sizeLabel(file.size)}. The limit is 10 MB.`);
      return;
    }
    setError(null);
    // The effect below revokes the previous preview URL once this one replaces it.
    setChosen({ url: URL.createObjectURL(file), name: file.name || "Pasted image", size: sizeLabel(file.size) });
  }, []);

  useEffect(() => {
    const onPaste = (event: ClipboardEvent) => {
      const file = Array.from(event.clipboardData?.files ?? []).find((f) => f.type.startsWith("image/"));
      if (!file) return;
      event.preventDefault();
      accept(file);
    };
    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
  }, [accept]);

  useEffect(() => () => {
    if (chosen) URL.revokeObjectURL(chosen.url);
  }, [chosen]);

  const word = DIRECTION_LABEL[direction];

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
          accept={ACCEPTED.join(",")}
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
              <button type="button" className={s.primary} onClick={() => notify("Reading the chart")}>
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
