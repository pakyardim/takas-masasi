// Full-screen stories: one slide at a time, a bar per slide that fills while it plays.
// Tap the right side (or →) for the next one, the left side (or ←) for the one before; hold to
// pause (or Space), swipe down (or Esc) to close. The last slide stays until closed.
import type { ComponentChildren } from "preact";
import { useEffect, useRef, useState } from "preact/hooks";
import { makeShare, ShareModal, type Share } from "../ShareModal";
import { music, type Track } from "./music";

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
  /** the music it asks for, most wanted first: moods (music.ts); its own id and "genel" are added */
  music?: string[];
  view: (c: Controls) => ComponentChildren;
}

const HOLD_MS = 220;
const PHONE = "(max-width: 600px)";      // where the story fills the screen (wrapped.css)

/** Colour what the browser draws around the page (status bar, toolbars) like the story, so the
 *  screen reads as one picture; null puts the page's own colour back. Browsers take it from the
 *  theme-color tag, newer Safari from the page's background. */
function tint(color: string | null) {
  const meta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
  if (meta) {
    meta.dataset.page ??= meta.content;
    meta.content = color ?? meta.dataset.page;
  }
  document.documentElement.style.backgroundColor = color ?? "";
}

export function Stories({ slides, tracks, start = 0, title, name, make, onClose }: {
  slides: Slide[]; start?: number; title: string; name: string;
  /** each story's track (music.ts); empty when the league has no music files */
  tracks?: (Track | null)[];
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
  const [muted, setMuted] = useState(music.muted);
  const hasMusic = !!tracks?.some(Boolean);
  const frame = useRef<HTMLDivElement>(null);
  const overlay = useRef<HTMLDivElement>(null);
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

  // the browser's bars take the colour of the story's top edge (the first colour of its background)
  useEffect(() => {
    const el = frame.current;
    const bg = el && matchMedia(PHONE).matches ? getComputedStyle(el).getPropertyValue("--bg") : "";
    tint(bg.match(/#[0-9a-f]{3,8}\b/i)?.[0] ?? "#0b0418");
  }, [at.i]);
  // phones whose browser can hide its bars (Android; iPhones cannot) show the stories full screen
  useEffect(() => {
    const el = overlay.current;
    if (el?.requestFullscreen && matchMedia(PHONE).matches) el.requestFullscreen({ navigationUI: "hide" }).catch(() => { /* not allowed: stay as is */ });
    return () => {
      tint(null);
      if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    };
  }, []);

  // music: the story's track; it stops with the pause button, in a background tab and on closing
  useEffect(() => { music.play(tracks?.[at.i] ?? null); }, [at.i, tracks]);
  useEffect(() => { music.hold(paused || hidden); }, [paused, hidden]);
  useEffect(() => () => music.stop(), []);
  const toggleSound = () => { music.setMuted(!muted); setMuted(!muted); };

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
    <div ref={overlay} class="wr-overlay" role="dialog" aria-modal="true" aria-label={title}>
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
            {hasMusic && (
              <button class="wr-icon" aria-label={muted ? "Sesi aç" : "Sesi kapat"} aria-pressed={!muted} onClick={toggleSound}>
                <svg viewBox="0 0 24 24" width="55%" height="55%" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                  <path d="M4 9.5v5h3.5l4.5 4v-13l-4.5 4H4z" fill="currentColor" />
                  {muted ? <><path d="M16 9.5l5 5" /><path d="M21 9.5l-5 5" /></> : <><path d="M15.5 9a4 4 0 0 1 0 6" /><path d="M18 6.5a7.5 7.5 0 0 1 0 11" /></>}
                </svg>
              </button>
            )}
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
