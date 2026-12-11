export const WINTER_MODES = ['seasonal', 'always', 'off'] as const;
export const LIGHT_PALETTES = ['classic', 'warm', 'frost'] as const;

export const SNOW_RANGES = {
  density: { label: 'Density', min: 10, max: 150, step: 5, unit: '' },
  speed: { label: 'Fall speed', min: 25, max: 200, step: 5, unit: '%' },
  size: { label: 'Flake size', min: 50, max: 175, step: 5, unit: '%' },
  wind: { label: 'Wind', min: -100, max: 100, step: 5, unit: '%' },
  opacity: { label: 'Opacity', min: 15, max: 100, step: 5, unit: '%' },
} as const;

export type SnowControl = keyof typeof SNOW_RANGES;

export interface WinterPreferences extends Record<SnowControl, number> {
  mode: (typeof WINTER_MODES)[number];
  snow: boolean;
  lights: boolean;
  santaHat: boolean;
  snowColor: string;
  lightPalette: (typeof LIGHT_PALETTES)[number];
}

export const DEFAULT_WINTER: WinterPreferences = {
  mode: 'seasonal',
  snow: true,
  lights: true,
  santaHat: true,
  snowColor: '#e4f2ff',
  lightPalette: 'classic',
  density: 45,
  speed: 65,
  size: 85,
  wind: 20,
  opacity: 60,
};

export function readWinterPreferences(raw: string | null): WinterPreferences {
  if (!raw) return DEFAULT_WINTER;

  try {
    const saved: Partial<WinterPreferences> | null = JSON.parse(raw);
    if (!saved || typeof saved !== 'object') return DEFAULT_WINTER;

    const preferences = { ...DEFAULT_WINTER };
    if (saved.mode && WINTER_MODES.includes(saved.mode)) preferences.mode = saved.mode;
    if (saved.lightPalette && LIGHT_PALETTES.includes(saved.lightPalette)) {
      preferences.lightPalette = saved.lightPalette;
    }
    if (typeof saved.snowColor === 'string' && /^#[\da-f]{6}$/i.test(saved.snowColor)) {
      preferences.snowColor = saved.snowColor;
    }
    for (const key of ['snow', 'lights', 'santaHat'] as const) {
      if (typeof saved[key] === 'boolean') preferences[key] = saved[key];
    }
    for (const key of Object.keys(SNOW_RANGES) as SnowControl[]) {
      const value = saved[key];
      if (typeof value !== 'number' || !Number.isFinite(value)) continue;
      const { min, max, step } = SNOW_RANGES[key];
      preferences[key] = Math.min(max, Math.max(min, Math.round(value / step) * step));
    }
    return preferences;
  } catch {
    return DEFAULT_WINTER;
  }
}

export function getWinterEffects(preferences: WinterPreferences, month: number) {
  const { mode, snow, lights, santaHat } = preferences;
  const christmas = mode === 'always' || (mode === 'seasonal' && month === 12);
  const winter = christmas || (mode === 'seasonal' && (month === 1 || month === 2));
  return { snow: snow && winter, lights: lights && christmas, santaHat: santaHat && christmas };
}
