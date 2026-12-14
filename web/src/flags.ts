// Features that are built but not live yet. Each is on in `npm run dev` and off in a published
// build, unless the build is made with its variable set:
//
//   VITE_WRAPPED=1 scripts/publish.sh
//
// The values are fixed when the site is built, so a feature that is off is left out of the
// published files altogether (not just hidden).

/** "2026 Paketlenmiş": the year in stories. Goes live at the end of December 2026. */
export const WRAPPED = import.meta.env.DEV || import.meta.env.VITE_WRAPPED === "1";

/** The year it looks back on. */
export const WRAPPED_YEAR = 2026;
