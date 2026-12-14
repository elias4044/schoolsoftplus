'use client';

import { useSyncExternalStore, type CSSProperties } from 'react';
import dynamic from 'next/dynamic';
import type { SnowfallProps } from 'react-snowfall';

import { useWinter } from '@/lib/winter-context';

import styles from './winter-effects.module.css';
import clsx from 'clsx';

const Snowfall = dynamic<SnowfallProps>(() => import('react-snowfall'), { ssr: false });
const MOTION_QUERY = '(prefers-reduced-motion: reduce)';
const readCanAnimate = () => !document.hidden && !window.matchMedia(MOTION_QUERY).matches;

function subscribeToMotion(listener: () => void) {
  const motion = window.matchMedia(MOTION_QUERY);
  motion.addEventListener('change', listener);
  document.addEventListener('visibilitychange', listener);
  return () => {
    motion.removeEventListener('change', listener);
    document.removeEventListener('visibilitychange', listener);
  };
}

const snowCanvasStyle: CSSProperties = { position: 'absolute', pointerEvents: 'none' };

function DashboardSnow() {
  const { preferences } = useWinter();
  const canAnimate = useSyncExternalStore(subscribeToMotion, readCanAnimate, () => false);
  if (!canAnimate) return null;

  const speed = preferences.speed / 100;
  const size = preferences.size / 100;
  const wind = preferences.wind / 40;

  return (
    <div aria-hidden="true" className={styles.snow} style={{ opacity: preferences.opacity / 100 }}>
      <Snowfall
        color={preferences.snowColor}
        snowflakeCount={preferences.density}
        speed={[0.65 * speed, 2.2 * speed]}
        radius={[0.6 * size, 2.5 * size]}
        wind={[wind - 0.35, wind + 0.35]}
        style={snowCanvasStyle}
      />
    </div>
  );
}

const LIGHT_COLORS = {
  classic: ['#ff6e79', '#ffc56e', '#81e5aa', '#87caff'],
  warm: ['#ffe7bb', '#ffcc7c', '#fff0cc', '#ffad6e'],
  frost: ['#9ec9ff', '#e1f8ff', '#a6a8ff', '#9befe8'],
};

const BULB_COUNT = 32;

export function WinterEffects() {
  const { effects, preferences } = useWinter();
  const colors = LIGHT_COLORS[preferences.lightPalette];

  return (
    <>
      {effects.snow && <DashboardSnow />}
      {effects.lights && (
        <div aria-hidden="true" className={styles.lights}>
          {Array.from({ length: BULB_COUNT }, (_, index) => (
            <span
              key={index}
              className={styles.bulb}
              style={{ color: colors[(index + Math.floor(index / 4)) % colors.length] }}
            />
          ))}
        </div>
      )}
    </>
  );
}

export function SantaHat({ className = "" }) {
  const { effects } = useWinter();
  if (!effects.santaHat) return null;

  return (
    <span aria-hidden="true" className={clsx(styles.hat, "right-2", className)}>
      <span className={styles.hatCap} />
      <span className={styles.hatTrim} />
      <span className={styles.hatPom} />
    </span>
  );
}
