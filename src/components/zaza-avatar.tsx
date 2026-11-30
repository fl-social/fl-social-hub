/**
 * Zaza, FL Social Hub's assistant: a friendly robot girl drawn in the app's ink-doodle style.
 * Uses fixed colours so she looks the same in light and dark mode.
 */
export function ZazaAvatar({ size = 48, animated = true, className = "" }: { size?: number; animated?: boolean; className?: string }) {
  const ink = "#1e1b2e";
  return (
    <svg viewBox="0 0 64 64" width={size} height={size} className={`shrink-0 overflow-visible ${className}`} role="img" aria-label="Zaza">
      {/* antenna with a bobbing heart */}
      <g className={animated ? "zaza-bob" : undefined}>
        <path d="M32 13.5c-.3-2.4.2-4.6 1-6.6" fill="none" stroke={ink} strokeWidth="2.2" strokeLinecap="round" />
        <path d="M33.4 6.6c-.8-1.7-3.3-1.4-3.3.6 0 1.4 1.8 2.6 3.3 3.7 1.5-1.1 3.3-2.3 3.3-3.7 0-2-2.5-2.3-3.3-.6z" fill="#ff6b9a" stroke={ink} strokeWidth="1.6" strokeLinejoin="round" />
      </g>
      {/* ear pods */}
      <path d="M9.4 26.6c2.9-.2 4.6 2.3 4.5 5.2-.1 2.9-1.9 5.4-4.7 5.2-2.6-.2-4.1-2.6-4-5.3.1-2.6 1.6-5 4.2-5.1z" fill="#ddf24c" stroke={ink} strokeWidth="2.2" strokeLinejoin="round" />
      <path d="M54.6 26.6c-2.9-.2-4.6 2.3-4.5 5.2.1 2.9 1.9 5.4 4.7 5.2 2.6-.2 4.1-2.6 4-5.3-.1-2.6-1.6-5-4.2-5.1z" fill="#ddf24c" stroke={ink} strokeWidth="2.2" strokeLinejoin="round" />
      {/* head */}
      <path d="M26.2 13.3c6.4-.4 13.3-.3 18.2 1.6 5.4 2.1 7.6 7.2 7.8 13.6.3 7.4-.6 14.1-5 18.4-4.1 4-10.2 4.6-15.6 4.5-5.6-.1-11.5-.9-15.1-5.2-3.5-4.2-4.3-10.5-3.9-17 .4-6.1 2.4-11.6 7.9-14 1.8-.8 3.7-1.7 5.7-1.9z" fill="#e8d5fa" stroke={ink} strokeWidth="2.3" strokeLinejoin="round" />
      {/* bow */}
      <g transform="rotate(18 46 15)">
        <path d="M46 15.6c-2.7-3.6-7.4-4-7.3-.6.1 3.3 4.7 3.5 7.3.6z" fill="#6c63ff" stroke={ink} strokeWidth="1.8" strokeLinejoin="round" />
        <path d="M46 15.6c2.7-3.6 7.4-4 7.3-.6-.1 3.3-4.7 3.5-7.3.6z" fill="#6c63ff" stroke={ink} strokeWidth="1.8" strokeLinejoin="round" />
        <circle cx="46" cy="15.4" r="1.9" fill="#ddf24c" stroke={ink} strokeWidth="1.5" />
      </g>
      {/* visor face */}
      <path d="M22.6 21.6c6.1-.6 12.9-.6 18.9 0 4 .4 6.3 3 6.3 7.3 0 4.4-2.2 7.2-6.3 7.7-6 .6-12.8.6-18.9 0-4.1-.4-6.4-3.4-6.4-7.7 0-4.3 2.3-6.9 6.4-7.3z" fill={ink} />
      {/* happy eyes (blink) */}
      <g className={animated ? "zaza-blink" : undefined} style={{ transformOrigin: "32px 29px" }}>
        <path d="M22.8 30.2c1.6-2.6 4.6-2.6 6.2 0" fill="none" stroke="#ddf24c" strokeWidth="2.4" strokeLinecap="round" />
        <path d="M35 30.2c1.6-2.6 4.6-2.6 6.2 0" fill="none" stroke="#ddf24c" strokeWidth="2.4" strokeLinecap="round" />
      </g>
      {/* little smile */}
      <path d="M29.3 33.4c1.7 1.3 3.7 1.3 5.4 0" fill="none" stroke="#ddf24c" strokeWidth="1.8" strokeLinecap="round" />
      {/* sparkle on the visor */}
      <path d="M43.4 23.8l.5 1.4 1.4.5-1.4.5-.5 1.4-.5-1.4-1.4-.5 1.4-.5z" fill="#ffffff" opacity=".85" />
      {/* blush */}
      <ellipse cx="19.2" cy="41.2" rx="3.2" ry="1.9" fill="#ff8fb1" opacity=".8" />
      <ellipse cx="44.8" cy="41.2" rx="3.2" ry="1.9" fill="#ff8fb1" opacity=".8" />
      {/* chin dimple / mouth speaker dots */}
      <path d="M29.8 45.4h.1M32 45.8h.1M34.2 45.4h.1" stroke={ink} strokeWidth="1.6" strokeLinecap="round" />
    </svg>
  );
}
