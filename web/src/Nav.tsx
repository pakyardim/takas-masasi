// Page navigation that never wraps or squeezes:
// - wide screens: every page in one row, as an icon; its name shows on hover (and to screen readers);
// - narrower: as many as fit, the rest under a "more" button (it shows the open page's icon when
//   that page is one of the hidden ones);
// - phones: one button with the open page's name; it opens a sheet with every page.
import { useEffect, useLayoutEffect, useRef, useState } from "preact/hooks";
import { PageIcon } from "./icons";
import { HOME, hrefOf, plainClick } from "./route";

export type NavPage = { id: string; label: string; desc?: string; special?: boolean };
const PHONE = 640;
const GAP = 4;

export function Nav({ pages: all, active, onOpen }: { pages: NavPage[]; active: string; onOpen: (id: string) => void }) {
  // the home page is reached from the logo; on phones it is also the first item of the sheet
  const pages = all.filter((p) => p.id !== HOME);
  const nav = useRef<HTMLElement>(null);
  const measure = useRef<HTMLDivElement>(null);
  const [fit, setFit] = useState(pages.length);
  const [phone, setPhone] = useState(false);
  const [menu, setMenu] = useState(false);
  const cur = all.find((p) => p.id === active) ?? pages[0];

  // how many pages fit in the row, measured from a hidden copy of the buttons
  useLayoutEffect(() => {
    const el = nav.current, m = measure.current;
    if (!el || !m) return;
    const calc = () => {
      const isPhone = window.innerWidth <= PHONE;
      setPhone(isPhone);
      if (isPhone) return;
      const ws = [...m.querySelectorAll<HTMLElement>("[data-w]")].map((b) => b.offsetWidth + GAP);
      // the "more" button shows three dots, or the open page's icon when that page is hidden
      const mores = [...m.querySelectorAll<HTMLElement>("[data-more]")].map((b) => b.offsetWidth + GAP);
      const ai = pages.findIndex((p) => p.id === active);
      const labelW = (el.querySelector<HTMLElement>(".nav-label")?.offsetWidth ?? 0) + GAP;
      const cs = getComputedStyle(el);
      const room = el.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight) - labelW;
      const all = ws.reduce((a, b) => a + b, 0);
      if (all <= room) { setFit(pages.length); return; }
      let k = ws.length - 1;
      for (; k > 0; k--) {
        const moreW = ai >= k ? mores[ai + 1] : mores[0];
        if (ws.slice(0, k).reduce((a, b) => a + b, 0) + moreW <= room) break;
      }
      setFit(k);
    };
    calc();
    const ro = new ResizeObserver(calc);
    ro.observe(el);
    document.fonts?.ready.then(calc);
    return () => ro.disconnect();
  }, [pages.map((p) => p.id + p.label).join(), active]);

  // close the menu on Escape, outside click, or when the page changes
  useEffect(() => setMenu(false), [active]);
  useEffect(() => {
    if (!menu) return;
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") setMenu(false); };
    const click = (e: MouseEvent) => { if (!(e.target as HTMLElement).closest(".nav-menu, .nav-more, .nav-current")) setMenu(false); };
    document.addEventListener("keydown", key);
    document.addEventListener("click", click);
    return () => { document.removeEventListener("keydown", key); document.removeEventListener("click", click); };
  }, [menu]);

  const tabClass = (p: NavPage) => `tab${p.id === active ? " active" : ""}${p.special ? " tab-special" : " tab-icon"}`;
  /** an icon for a page; the flagged special page keeps its name */
  const face = (p: NavPage) => (p.special ? p.label : <PageIcon id={p.id} />);
  const shown = phone ? [] : pages.slice(0, fit);
  const hidden = phone ? all : pages.slice(fit);
  const activeHidden = hidden.some((p) => p.id === active);

  return (
    <nav ref={nav} class={phone ? "nav-phone" : ""} aria-label="Sayfalar">
      <span class="nav-label"><span class="ball" /> Fantasy Basketbol</span>
      {shown.map((p) => (
        <a key={p.id} href={hrefOf(p.id)} class={tabClass(p)} aria-current={p.id === active ? "page" : undefined}
          aria-label={p.label} data-tip={p.special ? undefined : p.label}
          onClick={(e) => { if (plainClick(e)) { e.preventDefault(); onOpen(p.id); } }}>{face(p)}</a>
      ))}
      {phone ? (
        <button class={`nav-current${cur?.special ? " tab-special" : ""}`} aria-expanded={menu} onClick={() => setMenu(!menu)}>
          <span class="burger" aria-hidden="true" /><span class="nav-current-label">{cur?.label}</span><span class="caret" aria-hidden="true" />
        </button>
      ) : hidden.length > 0 && (
        <button class={`tab tab-icon nav-more${activeHidden ? " active" : ""}`} aria-expanded={menu} onClick={() => setMenu(!menu)}
          aria-label={activeHidden ? `${cur.label} · diğer sayfalar` : "Diğer sayfalar"} data-tip={menu ? undefined : activeHidden ? cur.label : "Diğer sayfalar"}>
          <PageIcon id={activeHidden ? cur.id : "more"} /><span class="caret" aria-hidden="true" />
        </button>
      )}
      {menu && (
        <>
          {phone && <div class="nav-backdrop" onClick={() => setMenu(false)} />}
          <div class={phone ? "nav-menu nav-sheet" : "nav-menu"} role="menu">
            {phone && <div class="nav-sheet-head">Sayfalar</div>}
            {hidden.map((p) => (
              <a key={p.id} role="menuitem" href={hrefOf(p.id)} class={`nav-item${p.id === active ? " active" : ""}${p.special ? " special" : ""}`}
                aria-current={p.id === active ? "page" : undefined}
                onClick={(e) => { if (plainClick(e)) { e.preventDefault(); setMenu(false); onOpen(p.id); } }}>
                <b><PageIcon id={p.id} size={20} />{p.label}</b>
                {phone && p.desc && <span>{p.desc}</span>}
              </a>
            ))}
          </div>
        </>
      )}
      {/* hidden copy for measuring */}
      <div ref={measure} class="nav-measure" aria-hidden="true">
        {pages.map((p) => <span key={p.id} data-w class={tabClass(p)}>{face(p)}</span>)}
        {["more", ...pages.map((p) => p.id)].map((id, i) => <span key={i} data-more class="tab tab-icon nav-more active"><PageIcon id={id} /><span class="caret" /></span>)}
      </div>
    </nav>
  );
}
