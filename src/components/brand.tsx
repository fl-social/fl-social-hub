/**
 * The Tables logo: two tablets (Habakkuk 2:2, "make it plain upon tables"). The purple
 * tablet sits behind with deep purple writing; the lime one is in front, tilted, with a tick.
 * TablesIntro (brand-intro.tsx) animates into this same drawing.
 */

export const TABLET = "M0 100 L0 35 A35 35 0 0 1 70 35 L70 100 Z";
export const BRAND = { purple: "#6c63ff", deep: "#3f2a63", lime: "#ddf24c", ink: "#1e1b2e" };
/** Where the front tablet sits relative to the back one. */
export const FRONT = "translate(45 -4) rotate(10 35 50)";

/** The tablets' drawing, in a 70×100 unit space with the front tablet overhanging to the right. */
export function TabletsArt() {
  return (
    <>
      <path d={TABLET} fill={BRAND.purple} />
      <rect x="14" y="44" width="42" height="6" rx="3" fill={BRAND.deep} />
      <rect x="14" y="60" width="30" height="6" rx="3" fill={BRAND.deep} />
      <rect x="14" y="76" width="38" height="6" rx="3" fill={BRAND.deep} />
      <g transform={FRONT}>
        <path d={TABLET} fill={BRAND.lime} />
        <rect x="14" y="44" width="42" height="6" rx="3" fill={BRAND.ink} />
        <rect x="14" y="60" width="26" height="6" rx="3" fill={BRAND.ink} />
        <path d="M16 80 L27 89 L50 68" fill="none" stroke={BRAND.ink} strokeWidth="7" strokeLinecap="round" strokeLinejoin="round" />
      </g>
    </>
  );
}

/** The twin-tablets mark on its own (sidebar, reports). */
export function TablesMark({ className, title }: { className?: string; title?: string }) {
  return (
    <svg viewBox="-8 -14 136 128" className={className} role={title ? "img" : undefined} aria-hidden={title ? undefined : true}>
      {title && <title>{title}</title>}
      <TabletsArt />
    </svg>
  );
}

/** "tables" with the lime highlighter stroke under it ("make it plain"). */
export function TablesWord({ className = "" }: { className?: string }) {
  return <span className={`tables-word font-display font-extrabold tracking-tight ${className}`}>tables</span>;
}
