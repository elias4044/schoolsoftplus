// A stack of schoolbooks in the current dashboard accent.
export function SubjectBooks() {
  return (
    <svg
      viewBox="0 0 360 148"
      aria-hidden="true"
      focusable="false"
      className="text-brand-strong pointer-events-none absolute right-0 bottom-0 h-full max-h-40 w-auto opacity-15 @2xl:opacity-95"
      fill="currentColor"
    >
      <circle cx="220" cy="128" r="120" opacity=".09" />
      <circle cx="220" cy="128" r="90" opacity=".13" />
      <g fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round">
        <path d="M92 68h14m-7 -7v14m190 -44h14m-7 -7v14M64 116h8m-4 -4v8" />
        <circle cx="121" cy="31" r="4" />
        <circle cx="322" cy="86" r="3" />
        <path d="M128 50Q56 28 58 61T129 115" strokeDasharray="3 6" />
      </g>
      <g transform="translate(137 57) rotate(-8)">
        <path d="M0 0V-10L96 -10L112 -5L96 0Z" fill="#fdc779" />
        <path d="M0 -10h15V0H0a5 5 0 0 1 0 -10" fill="#f58985" />
        <path d="M99 -9L112 -5L99 -1Z" className="fill-foreground" />
      </g>
      {[0, 1, 2].map((i) => (
        <g
          key={i}
          transform={['translate(99 118)', 'translate(284 87) scale(-1 1)', 'translate(124 56)'][i]}
        >
          <path d="M16 0H178V32H16a16 16 0 0 1 0 -32" className="fill-card" />
          <path d="M16 0H178V32H16a16 16 0 0 1 0 -32" opacity={1 - i * 0.22} />
          <path d="M28 5H178Q173 16 178 27H28a11 11 0 0 1 0 -22" fill="#ede6dd" />
          <path d="M35 12H175M36 19H175" stroke="#bcaeaa" strokeWidth="1.5" />
          {i === 2 && <path d="M123 12h16v33l-8 -7 -8 7z" fill="#f58985" />}
        </g>
      ))}
    </svg>
  );
}
