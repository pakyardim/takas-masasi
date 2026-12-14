// Full-screen stories: one slide at a time, a bar per slide that fills while it plays.
// Tap the right side (or →) for the next one, the left side (or ←) for the one before; hold to
// pause (or Space), swipe down (or Esc) to close. The last slide stays until closed.
import type { ComponentChildren } from "preact";
import { useEffect, useRef, useState } from "preact/hooks";
import { makeShare, ShareModal, type Share } from "../ShareModal";

export type ShareKind = "card" | "poster";
export interface Controls { share: (kind: ShareKind) => void; restart: () => void; busy: boolean }
export interface Slide {
  id: string;
  /** chapter name (landing page list, screen readers) */
  label: string;
  /** colour scheme: a t-<theme> class in wrapped.css */
  theme: string;
  /** how long it plays */
  ms: number;
  view: (c: Controls) => ComponentChildren;
}

const HOLD_MS = 220;

export function Stories({ slides, start = 0, title, name, make, onClose }: {
  slides: Slide[]; start?: number; title: string; name: string;
  make: (kind: ShareKind) => Promise<HTMLCanvasElement>; onClose: () => void;
}) {
  const last = slides.length - 1;
  // n counts visits, so coming back to a slide plays it (and its bar) from the start
  const [at, setAt] = useState({ i: Math.max(0, Math.min(start, last)), n: 0 });
  const [held, setHeld] = useState(false);
  const [paused, setPaused] = useState(false);
  const [hidden, setHidden] = useState(document.hidden);
  const [share, setShare] = useState<Share | null>(null);
  const [busy, setBusy] = useState(false);
  const frame = useRef<HTMLDivElement>(null);
  const press = useRef<{ t: number; x: number; y: number; timer: number } | null>(null);
  const shareOpen = useRef(false);
  shareOpen.current = !!share;

  const go = (i: number) => setAt((a) => ({ i: Math.max(0, Math.min(last, i)), n: a.n + 1 }));
  const next = () => setAt((a) => (a.i < last ? { i: a.i + 1, n: a.n + 1 } : a));
  const prev = () => setAt((a) => ({ i: Math.max(0, a.i - 1), n: a.n + 1 }));

  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    frame.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (shareOpen.current) return;              // the image dialog handles its own keys
      if (e.key === "Escape") onClose();
      else if (e.key === "ArrowRight") next();
      else if (e.key === "ArrowLeft") prev();
      else if (e.key === " " && !(e.target as HTMLElement).closest?.("button")) { e.preventDefault(); setPaused((p) => !p); }
    };
    const onVisible = () => setHidden(document.hidden);
    document.addEventListener("keydown", onKey);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("visibilitychange", onVisible);
      document.body.style.overflow = overflow;
      before?.focus?.();
    };
  }, []);

  const onControl = (e: Event) => !!(e.target as HTMLElement).closest("button, a, select, input, [data-nonav]");
  const down = (e: PointerEvent) => {
    if (onControl(e) || e.button > 0) return;
    const timer = window.setTimeout(() => setHeld(true), HOLD_MS);
    press.current = { t: performance.now(), x: e.clientX, y: e.clientY, timer };
  };
  const up = (e: PointerEvent) => {
    const p = press.current;
    press.current = null;
    if (!p) return;
    clearTimeout(p.timer);
    setHeld(false);
    const dx = e.clientX - p.x, dy = e.clientY - p.y;
    if (dy > 90 && Math.abs(dx) < dy) return onClose();                   // swipe down
    if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy)) return dx < 0 ? next() : prev();
    if (performance.now() - p.t >= HOLD_MS) return;                        // a hold only pauses
    const box = frame.current!.getBoundingClientRect();
    if (e.clientX - box.left < box.width * 0.3) prev(); else next();
  };
  const cancel = () => {
    if (press.current) clearTimeout(press.current.timer);
    press.current = null;
    setHeld(false);
  };

  const doShare = async (kind: ShareKind) => {
    setBusy(true);
    try {
      setShare(await makeShare(await make(kind), kind === "card" ? `${name}-hikaye` : name));
    } catch (e) {
      alert("Görsel oluşturulamadı: " + (e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const slide = slides[at.i];
  const stopped = held || paused || hidden || busy || !!share;
  const controls: Controls = { share: doShare, restart: () => go(0), busy };
  return (
    <div class="wr-overlay" role="dialog" aria-modal="true" aria-label={title}>
      <div class="wr-stage">
        <button class="wr-side prev" aria-label="Önceki" onClick={prev} disabled={at.i === 0}>‹</button>
        <div ref={frame} tabIndex={-1} class={`wr-frame t-${slide.theme}${stopped ? " paused" : ""}${held ? " held" : ""}`}
          onPointerDown={down} onPointerUp={up} onPointerCancel={cancel} onContextMenu={(e) => e.preventDefault()}>
          <div class="wr-bars" aria-hidden="true">
            {slides.map((s, k) => (
              <div key={k} class={`wr-bar${k < at.i ? " done" : k === at.i ? " now" : ""}`}>
                {k === at.i ? <i key={at.n} style={`--ms:${s.ms}ms`} onAnimationEnd={next} /> : <i />}
              </div>
            ))}
          </div>
          <div class="wr-head">
            <span class="wr-brand">takas<span>masası</span></span>
            <span class="wr-count">{at.i + 1}/{slides.length}</span>
            <button class="wr-icon" aria-label={paused ? "Devam et" : "Durdur"} onClick={() => setPaused((p) => !p)}>{paused ? "▶" : "❚❚"}</button>
            <button class="wr-icon" aria-label="Kapat" onClick={onClose}>✕</button>
          </div>
          <div key={`${at.i}-${at.n}`} class={`wr-slide t-${slide.theme}`} aria-live="polite" aria-label={slide.label}>
            {slide.view(controls)}
          </div>
        </div>
        <button class="wr-side next" aria-label="Sonraki" onClick={next} disabled={at.i === last}>›</button>
      </div>
      {share && <ShareModal share={share} onClose={() => setShare(null)} />}
    </div>
  );
}
