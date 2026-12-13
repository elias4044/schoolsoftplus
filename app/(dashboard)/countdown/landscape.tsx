import { memo, useId } from 'react';

import styles from './countdown.module.css';

// Stable scenery keeps the sky still between timer ticks.
function noise(i: number) {
  const n = Math.sin(i * 37.91) * 43758.5453;
  return n - Math.floor(n);
}

function ridge(points: number[], seed: number) {
  const count = 240;
  return (
    Array.from({ length: count + 1 }, (_, i) => {
      const t = (i / count) * (points.length - 1);
      const j = Math.floor(t);
      const height = points[j] + ((points[j + 1] ?? points[j]) - points[j]) * (t - j);
      return (
        (i ? 'L' : 'M') +
        i * 5 +
        ' ' +
        Math.round(height + noise(i + seed) * 9 + Math.sin(i * 0.65) * 4)
      );
    }).join(' ') + ' V600 H0 Z'
  );
}

const peaks = [
  ridge([320, 278, 335, 260, 307, 275, 337, 296, 344, 310, 351, 295, 340, 267, 302, 210, 261], 1),
  ridge([260, 338, 301, 345, 336, 371, 343, 391, 353, 320, 365, 393, 380, 336, 358, 308, 273], 7),
  ridge([340, 327, 374, 396, 427, 400, 439, 428, 398, 413, 432, 442, 412, 394, 341, 326, 285], 13),
];
const sky = Array.from({ length: 140 }, (_, i) => (
  <circle
    key={i}
    cx={noise(i) * 1200}
    cy={noise(i + 180) * 325}
    r={0.35 + noise(i + 370) * 1.25}
    opacity={noise(i + 230) * 0.8 + 0.2}
  />
));
const trees = Array.from({ length: 180 }, (_, i) => {
  const x = i * 6.8;
  const edge = Math.abs(x - 600) / 600;
  const y = 550 - 150 * edge ** 3 + Math.sin(i * 0.12) * 12;
  const size = (0.08 + noise(i) * 0.95) * (0.2 + edge ** 4);
  return (
    <path
      key={i}
      transform={`translate(${x} ${y}) scale(${size})`}
      d="M0 -102L-10 -66L-5 -68L-16 -42L-9 -45L-21 -20L-12 -24L-25 0H25L12 -24L21 -20L9 -45L16 -42L5 -68L10 -66Z"
    />
  );
});

export const Landscape = memo(function Landscape({
  color,
  full = false,
}: {
  color: string;
  full?: boolean;
}) {
  const id = useId();
  const sun = full ? '50%' : '78%';
  return (
    <div aria-hidden className={styles.scene} style={{ color }}>
      <div
        className={styles.sky}
        style={{
          background: `radial-gradient(ellipse 52% 48% at ${sun} ${full ? '81%' : '60%'}, #ffcc91, #fb947f 16%, transparent 62%), linear-gradient(#080e25, color-mix(in oklch, currentColor 56%, #141337) ${full ? '62%' : '48%'}, currentColor 80%, #15132b)`,
        }}
      />
      <svg
        className={styles.stars}
        viewBox="0 0 1200 600"
        preserveAspectRatio="xMidYMin slice"
        fill="white"
      >
        {sky}
      </svg>
      <div className={styles.sun} style={{ left: sun }} />
      <svg className={styles.mountains} viewBox="0 0 1200 600" preserveAspectRatio="none">
        <defs>
          <linearGradient id={id} x2="0" y2="1">
            <stop offset=".58" stopColor="#0b102b" stopOpacity="0" />
            <stop offset="1" stopColor="#070d1d" />
          </linearGradient>
        </defs>
        {peaks.map((path, i) => (
          <path
            key={i}
            d={path}
            fill={`color-mix(in oklch, currentColor ${54 - i * 17}%, #12132f)`}
          />
        ))}
        <path d="M0 370Q270 415 460 473T860 453T1200 346V600H0Z" fill="#12172f" />
        <g fill="#080d20">
          {trees}
          <path d="M0 402Q260 565 600 540T1200 408V600H0Z" />
        </g>
        <rect width="1200" height="600" fill={`url(#${id})`} />
      </svg>
      <div className={full ? styles.shade : styles.scrim} />
    </div>
  );
});
