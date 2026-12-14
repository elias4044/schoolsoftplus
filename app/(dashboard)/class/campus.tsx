import { memo } from 'react';

// Decorative campus skyline in the current dashboard accent.
export const Campus = memo(function Campus() {
  return (
    <svg
      aria-hidden="true"
      focusable="false"
      viewBox="0 0 480 156"
      className="text-brand-strong pointer-events-none absolute right-0 bottom-0 h-full max-h-44 w-auto opacity-90 @max-2xl:translate-x-24 @max-2xl:opacity-30"
      fill="currentColor"
    >
      <circle cx="298" cy="112" r="108" opacity=".09" />
      <circle cx="298" cy="112" r="83" opacity=".13" />
      <path opacity=".2" d="M5 156Q35 118 92 126T198 112T330 119T480 92V156" />
      <g fill="none" stroke="currentColor" strokeLinecap="round" strokeWidth="2">
        <path d="M112 66q8 -1 12 5q2 -7 11 -9m9 -14q6 -1 9 4q2 -5 8 -6m209 12q7 -1 10 5q2 -7 9 -8" />
      </g>
      <g className="fill-card">
        <path d="M161 156V98H407V156" />
        <path d="M247 156V69L284 47L321 69V156" />
      </g>
      <path opacity=".32" d="M161 156V98H407V156H319V73H249V156Z" />
      <path opacity=".64" d="M147 100l19 -18h82v18zm172 0V82h82l20 18z" />
      <path d="M238 73l46 -30 46 30h-12l-34 -21 -34 21zM283 46V18h2v28zm2 -27q9 5 23 0v12q-13 5 -23 0z" />
      <path opacity=".6" d="M246 72h76v4h-76zM248 114h72v4h-72zM256 120h5v36h-5zm51 0h5v36h-5z" />
      <circle cx="284" cy="95" r="13" fill="none" stroke="currentColor" strokeWidth="3" />
      <path
        d="M284 86v9l6 3"
        fill="none"
        stroke="currentColor"
        strokeLinecap="round"
        strokeWidth="2"
      />
      <path d="M272 156v-19a12 12 0 0 1 24 0v19z" opacity=".8" />
      {[174, 192, 210, 228, 330, 348, 366, 384].map((x) => (
        <path
          key={x}
          transform={`translate(${x} 109)`}
          d="M0 0h9v15H0zm0 24h9v15H0z"
          opacity=".76"
        />
      ))}
      {[95, 136, 425, 460].map((x, i) => (
        <g key={x} transform={`translate(${x} 156) scale(${i % 2 ? 1 : 0.7})`}>
          <path d="M0 -8C-42 -8 -18 -83 0 -83S42 -8 0 -8" className="fill-card" />
          <path d="M0 -8C-42 -8 -18 -83 0 -83S42 -8 0 -8" opacity=".55" />
          <path
            d="M0 0v-52m0 31L-10 -34m10 4 9 -12"
            stroke="currentColor"
            strokeWidth="3"
            fill="none"
          />
        </g>
      ))}
    </svg>
  );
});
