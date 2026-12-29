/**
 * The word អាន, drawn for ANNN rather than set in a font. Its strokes are those of the mark,
 * and the arch that អ and ា form together is a doorway with the lamp lit inside. Each stroke
 * runs the way a hand would write it, so the word can write itself.
 */
const STROKES: { path: string; width: number }[] = [
  // អ: the head and first stem, its foot, the bar, and the second foot.
  { path: 'M113 35C100 50 86 44 77 31L46 68 72 94V200', width: 17 },
  { path: 'M72 197C44 188 30 172 38 154C44 141 58 140 72 149', width: 12 },
  { path: 'M72 124H162', width: 10 },
  { path: 'M162 197C134 188 120 172 128 154C134 141 148 140 162 149', width: 12 },
  // The second stem, which ា carries over into the arch.
  { path: 'M162 200V94L136 68C150 38 172 24 196 24C232 24 254 52 254 92V200', width: 17 },
  // ន: from the curl, over the top, down through the bowl and back to its short stem.
  {
    path: 'M381 74C367 70 359 86 368 95C379 105 402 98 402 78V68C402 41 384 24 358 24C332 24 314 40 314 63C314 118 402 104 402 158C402 184 386 200 366 200C344 200 338 170 314 168',
    width: 15,
  },
  { path: 'M314 140V200', width: 17 },
];

interface Props {
  className?: string;
  /** Writes the word and then lights the lamp. Only for the first welcome. */
  written?: boolean;
}

export function Word({ className = '', written = false }: Props) {
  return (
    <svg
      viewBox="14 0 412 262"
      role="img"
      aria-label="អាន"
      lang="km"
      className={`overflow-visible ${written ? 'word-written' : ''} ${className}`}
    >
      <defs>
        {/* The strokes catch the light nearest the lamp. */}
        <radialGradient
          id="word-lit"
          gradientUnits="userSpaceOnUse"
          cx="208"
          cy="150"
          r="215"
        >
          <stop offset="0" stopColor="var(--color-alcove-lamp)" />
          <stop offset="0.42" stopColor="var(--color-alcove-glow)" />
          <stop offset="1" stopColor="var(--color-on-alcove)" />
        </radialGradient>
        <radialGradient
          id="word-halo"
          gradientUnits="userSpaceOnUse"
          cx="208"
          cy="158"
          r="190"
        >
          <stop offset="0" stopColor="var(--color-alcove-lamp)" stopOpacity="0.4" />
          <stop offset="0.35" stopColor="var(--color-alcove-lamp)" stopOpacity="0.15" />
          <stop offset="0.7" stopColor="var(--color-alcove-lamp)" stopOpacity="0.03" />
          <stop offset="1" stopColor="var(--color-alcove-lamp)" stopOpacity="0" />
        </radialGradient>
        <linearGradient id="word-floor" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="var(--color-alcove-lamp)" stopOpacity="0.55" />
          <stop offset="1" stopColor="var(--color-alcove-lamp)" stopOpacity="0" />
        </linearGradient>
        <filter id="word-soft" x="-30%" y="-30%" width="160%" height="160%">
          <feGaussianBlur stdDeviation="5" />
        </filter>
      </defs>
      <g className="word-light">
        <circle cx="208" cy="158" r="190" fill="url(#word-halo)" />
        {/* Light falls out of the doorway, across the floor. */}
        <path
          d="M190 204H226L272 268H144Z"
          fill="url(#word-floor)"
          filter="url(#word-soft)"
        />
        <path d="M196 208V122a12 12 0 0 1 24 0v86Z" fill="var(--color-alcove-lamp)" />
      </g>
      <g fill="none" stroke="url(#word-lit)" strokeLinecap="round" strokeLinejoin="round">
        {STROKES.map(({ path, width }, index) => (
          <path
            key={path}
            d={path}
            pathLength={1}
            strokeWidth={width}
            className="word-stroke"
            style={{ '--turn': index } as React.CSSProperties}
          />
        ))}
      </g>
    </svg>
  );
}
