// One line icon per page, for the menu (Nav.tsx). 24×24, drawn with the text colour.
import type { ComponentChildren } from "preact";

const PATHS: Record<string, ComponentChildren> = {
  // two arrows passing each other
  trade: <><path d="M4 8h14" /><path d="M14 4l4 4-4 4" /><path d="M20 16H6" /><path d="M10 12l-4 4 4 4" /></>,
  // a question mark
  whatif: <><circle cx="12" cy="12" r="9" /><path d="M9.5 9.5a2.5 2.5 0 1 1 3.6 2.2c-.7.4-1.1.9-1.1 1.8" /><path d="M12 17h.01" /></>,
  // a calendar
  fixture: <><rect x="4" y="5" width="16" height="15" rx="2" /><path d="M4 10h16" /><path d="M8 3v4" /><path d="M16 3v4" /></>,
  // a padlock: the roster locked at the start of the week
  nomoves: <><rect x="5" y="11" width="14" height="9" rx="2" /><path d="M8 11V8a4 4 0 0 1 8 0v3" /><path d="M12 15v2" /></>,
  // a lightning bolt
  power: <path d="M13 3L5 14h6l-1 7 8-11h-6l1-7z" />,
  // a numbered table
  standings: <><path d="M10 6h10" /><path d="M10 12h10" /><path d="M10 18h10" /><path d="M4 6h2" /><path d="M4 12h2" /><path d="M4 18h2" /></>,
  // a cup
  playoffs: <><path d="M8 4h8v5a4 4 0 0 1-8 0V4z" /><path d="M8 6H5a3 3 0 0 0 3 4" /><path d="M16 6h3a3 3 0 0 1-3 4" /><path d="M12 13v4" /><path d="M8 20h8" /></>,
  // bars of a chart
  leaders: <><path d="M5 20V12" /><path d="M12 20V5" /><path d="M19 20v-6" /><path d="M3 20h18" /></>,
  // a medical cross
  injuries: <><rect x="4" y="4" width="16" height="16" rx="3" /><path d="M12 8v8" /><path d="M8 12h8" /></>,
  // a clipboard with picks
  draft: <><rect x="6" y="5" width="12" height="16" rx="2" /><path d="M9 5V3h6v2" /><path d="M9 11h6" /><path d="M9 15h6" /></>,
  // a player with a plus
  moves: <><circle cx="10" cy="8" r="3.5" /><path d="M3.5 20a6.5 6.5 0 0 1 13 0" /><path d="M19 7v6" /><path d="M16 10h6" /></>,
  // a present
  wrapped: <><rect x="4" y="9" width="16" height="11" rx="1.5" /><path d="M3 9h18" /><path d="M12 9v11" /><path d="M12 9c-2-4-6-3-4 0" /><path d="M12 9c2-4 6-3 4 0" /></>,
  home: <><path d="M4 11l8-7 8 7" /><path d="M6 10v10h12V10" /></>,
  more: <><path d="M5 12h.01" /><path d="M12 12h.01" /><path d="M19 12h.01" /></>,
};

export function PageIcon({ id, size = 22 }: { id: string; size?: number }) {
  return (
    <svg class="page-icon" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width={id === "more" ? 3 : 1.9}
      stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
      {PATHS[id] ?? <circle cx="12" cy="12" r="4" />}
    </svg>
  );
}
