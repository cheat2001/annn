/** The ANNN mark: arches within arches, with a light left on inside. */
export function Mark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 64 64" className={className} aria-hidden="true">
      <g fill="none" stroke="currentColor" strokeWidth="4.5" strokeLinecap="round">
        <path d="M10 54V31a22 22 0 0 1 44 0v23" />
        <path d="M20 54V31a12 12 0 0 1 24 0v23" />
      </g>
      <path className="fill-lamp" d="M28 56V32a4 4 0 0 1 8 0v24Z" />
    </svg>
  );
}
