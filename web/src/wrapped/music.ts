// Background music for the stories of "Paketlenmiş".
//
// The tracks are files the league's owner puts in data/music (not in the repo, published with the
// data). A file's name says when it plays and where it starts:
//
//     <slot>[-anything][@seconds].mp3        gaza.mp3 · gaza-2@45.mp3 · huzun-o sarki@72.mp3
//
// slot: a mood (genel, acilis, gaza, huzun, komik, gerilim, zafer, kapanis) or a story's id (intro,
// record, mvp, heart ...) for one story only. Each story asks for slots in order (its own id first,
// then the moods its numbers call for, then "genel") and gets the first one that has a file. The
// same track keeps playing over stories that land on it; a slot with several files moves on to the
// next one each time the music comes back to it. No files: no music, and no sound button.
// credits.txt in the same folder (one line) is printed under the stories' start button.
import { dataFile } from "../store";

export const MOODS = ["genel", "acilis", "gaza", "huzun", "komik", "gerilim", "zafer", "kapanis"] as const;
export type Mood = (typeof MOODS)[number];
export interface Track { file: string; slot: string; start: number; url: string }

const AUDIO = /\.(mp3|m4a|aac|ogg|wav)$/i;
const plain = (s: string) => s.toLocaleLowerCase("tr").replace(/ı/g, "i").replace(/ş/g, "s").replace(/ç/g, "c").replace(/ğ/g, "g").replace(/ö/g, "o").replace(/ü/g, "u");

/** "gaza-2@45.mp3" -> slot "gaza", starting at 0:45; null for a file that is not audio. */
export function parseTrack(file: string): { slot: string; start: number } | null {
  if (!AUDIO.test(file)) return null;
  const [name, at] = file.replace(AUDIO, "").split("@");
  const slot = plain(name.trim()).split(/[-_ .]/)[0];
  const start = Number(at);
  return slot ? { slot, start: Number.isFinite(start) && start > 0 ? start : 0 } : null;
}

/** The track of each story. `wants`: per story, the slots it asks for, most wanted first. */
export function planTracks(wants: string[][], tracks: Track[]): (Track | null)[] {
  const bySlot = new Map<string, Track[]>();
  for (const t of [...tracks].sort((a, b) => a.file.localeCompare(b.file))) bySlot.set(t.slot, [...(bySlot.get(t.slot) ?? []), t]);
  const turn = new Map<string, number>();
  let last: string | null = null;
  return wants.map((slots) => {
    const slot = slots.find((s) => bySlot.has(s));
    if (!slot) return null;                              // nothing fits: whatever plays goes on
    if (slot !== last) turn.set(slot, (turn.get(slot) ?? -1) + 1);
    last = slot;
    const files = bySlot.get(slot)!;
    return files[turn.get(slot)! % files.length];
  });
}

let tracks: Track[] | null = null;
let loading: Promise<Track[]> | null = null;

/** The files in data/music (asked once); none when the folder is empty or not there. */
export function loadMusic(): Promise<Track[]> {
  loading ??= fetch(dataFile("music/index.json"), { cache: "no-cache" })
    .then((r) => (r.ok ? r.json() : []))
    .then((files: unknown) => (Array.isArray(files) ? files : []).flatMap((f): Track[] => {
      const p = typeof f === "string" ? parseTrack(f) : null;
      return p ? [{ file: f as string, ...p, url: dataFile(`music/${encodeURIComponent(f as string)}`) }] : [];
    }))
    .catch(() => [])                                     // no folder, or a host's HTML "not found" page
    .then((list) => (tracks = list));
  return loading;
}
export const musicTracks = (): Track[] => tracks ?? [];

/** Who made the music (data/music/credits.txt, one line): shown on the page when the licence asks
 *  for the author's name. Empty when there is no such file. */
export const loadCredits = (): Promise<string> => fetch(dataFile("music/credits.txt"), { cache: "no-cache" })
  .then((r) => (r.ok && (r.headers.get("content-type") ?? "").startsWith("text/plain") ? r.text() : ""))
  .then((t) => t.trim().slice(0, 600))
  .catch(() => "");

// ---------------------------------------------------------------- the player
const MUTE_KEY = "takas.wrapped.muted";
const VOLUME = 0.8, FADE_MS = 260;
const saved = () => { try { return localStorage.getItem(MUTE_KEY) === "1"; } catch { return false; } };

class Player {
  private el: HTMLAudioElement | null = null;
  private cur: Track | null = null;
  /** where each track was left, so coming back to it goes on from there */
  private left = new Map<string, number>();
  private turn = 0;
  private held = false;
  muted = saved();

  private audio(): HTMLAudioElement {
    if (!this.el) {
      this.el = new Audio();
      this.el.loop = true;
      this.el.preload = "auto";
      this.el.muted = this.muted;
    }
    return this.el;
  }
  /** volume from where it is to `to`; a phone that ignores volume just waits */
  private fade(to: number, turn: number): Promise<void> {
    const el = this.audio(), from = el.volume, t0 = performance.now();
    return new Promise((done) => {
      const step = () => {
        if (turn !== this.turn) return done();
        const p = Math.min(1, (performance.now() - t0) / FADE_MS);
        try { el.volume = from + (to - from) * p; } catch { /* read-only on some phones */ }
        if (p < 1) setTimeout(step, 30); else done();
      };
      step();
    });
  }
  private begin(t: Track) {
    const el = this.audio(), at = this.left.get(t.file) ?? t.start;
    this.cur = t;
    el.src = t.url;
    const seek = () => { if (at > 0 && at < (el.duration || Infinity)) el.currentTime = at; };
    if (el.readyState >= 1) seek(); else el.addEventListener("loadedmetadata", seek, { once: true });
    if (!this.held) el.play().catch(() => { /* not allowed yet: the next tap starts it */ });
  }
  /** Play this story's track (null: go on with what is playing). Call it inside the tap that
   *  opens the stories too: phones only let sound start from a tap. */
  play(t: Track | null) {
    if (!t) return;
    const el = this.audio();
    if (t.file === this.cur?.file) { if (el.paused && !this.held) el.play().catch(() => {}); return; }
    const turn = ++this.turn;
    if (!this.cur || el.paused) { el.volume = VOLUME; this.begin(t); return; }
    this.left.set(this.cur.file, el.currentTime);
    this.fade(0, turn).then(() => {
      if (turn !== this.turn) return;
      this.begin(t);
      this.fade(VOLUME, turn);
    });
  }
  /** the stories are paused, or the page is in the background */
  hold(on: boolean) {
    this.held = on;
    if (!this.el || !this.cur) return;
    if (on) this.el.pause(); else this.el.play().catch(() => {});
  }
  stop() {
    this.turn += 1;
    this.held = false;
    if (this.el) { this.el.pause(); this.el.removeAttribute("src"); this.el.load(); }
    this.cur = null;
    this.left.clear();
  }
  setMuted(on: boolean) {
    this.muted = on;
    if (this.el) this.el.muted = on;
    try { localStorage.setItem(MUTE_KEY, on ? "1" : "0"); } catch { /* private mode */ }
  }
  /** for tests and debugging: the file that is playing */
  get playing(): string | null { return this.cur?.file ?? null; }
}
export const music = new Player();
