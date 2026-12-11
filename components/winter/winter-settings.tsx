'use client';

import { useId } from 'react';

import { useWinter } from '@/lib/winter-context';
import {
  DEFAULT_WINTER,
  LIGHT_PALETTES,
  SNOW_RANGES,
  type SnowControl,
} from '@/lib/winter-preferences';
import { Button } from '@/components/ui/button';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';

const TOGGLES = [
  { key: 'snow', label: 'Snowfall' },
  { key: 'lights', label: 'Christmas lights' },
  { key: 'santaHat', label: 'Santa hat on the logo' },
] as const;

const PALETTE_LABELS = { classic: 'Multicolor', warm: 'Warm white', frost: 'Frosted blue' };

export function WinterSettings() {
  const { preferences, updatePreferences, effects } = useWinter();
  const id = useId();
  const isOff = preferences.mode === 'off';

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <label htmlFor={`${id}-mode`} className="text-sm font-medium">
            Show winter effects
          </label>
          <p className="text-muted-foreground mt-1 text-xs" id={`${id}-season`}>
            Seasonal mode brings snow in Dec–Feb and Christmas decorations in December.
          </p>
        </div>
        <Select
          value={preferences.mode}
          onValueChange={(mode: typeof preferences.mode) => updatePreferences({ mode })}
        >
          <SelectTrigger id={`${id}-mode`} aria-describedby={`${id}-season`} className="w-36">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="seasonal">Seasonal</SelectItem>
            <SelectItem value="always">Always on</SelectItem>
            <SelectItem value="off">Off</SelectItem>
          </SelectContent>
        </Select>
      </div>

      {!isOff && (
        <>
          {preferences.mode === 'seasonal' && !Object.values(effects).some(Boolean) && (
            <p className="text-muted-foreground text-xs">
              Choose Always on to preview your effects anytime.
            </p>
          )}

          <div className="flex flex-wrap gap-2">
            {TOGGLES.map(({ key, label }) => (
              <label
                key={key}
                className="border-border has-checked:bg-accent flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-2 text-sm"
              >
                <input
                  type="checkbox"
                  checked={preferences[key]}
                  onChange={(event) => updatePreferences({ [key]: event.target.checked })}
                  className="accent-primary size-4"
                />
                {label}
              </label>
            ))}
          </div>

          {preferences.snow && (
            <fieldset className="border-border space-y-3 rounded-xl border px-4 pb-4">
              <legend className="px-1 text-sm font-medium">Snowfall</legend>
              <p className="text-muted-foreground hidden text-xs motion-reduce:block">
                Snowfall is paused because reduced motion is enabled on your device.
              </p>
              <div className="grid gap-x-6 gap-y-4 sm:grid-cols-2">
                {(Object.keys(SNOW_RANGES) as SnowControl[]).map((key) => {
                  const { label, min, max, step, unit } = SNOW_RANGES[key];
                  return (
                    <label className="flex min-w-0 flex-col gap-2 text-xs" key={key}>
                      <span className="flex items-center justify-between gap-2">
                        {label}
                        <span className="text-muted-foreground tabular-nums" aria-hidden="true">
                          {preferences[key]}
                          {unit}
                        </span>
                      </span>
                      <input
                        type="range"
                        min={min}
                        max={max}
                        step={step}
                        value={preferences[key]}
                        aria-valuetext={`${preferences[key]}${unit}`}
                        onChange={(event) =>
                          updatePreferences({ [key]: event.target.valueAsNumber })
                        }
                        className="accent-primary w-full cursor-pointer"
                      />
                    </label>
                  );
                })}
                <label className="flex items-center justify-between gap-2 text-xs">
                  Snow color
                  <input
                    type="color"
                    value={preferences.snowColor}
                    onChange={(event) => updatePreferences({ snowColor: event.target.value })}
                    className="border-border bg-background h-8 w-12 cursor-pointer rounded-md border p-1"
                  />
                </label>
              </div>
            </fieldset>
          )}

          {preferences.lights && (
            <div className="flex flex-wrap items-center justify-between gap-3">
              <label htmlFor={`${id}-lights`} className="text-sm font-medium">
                Light colors
              </label>
              <Select
                value={preferences.lightPalette}
                onValueChange={(lightPalette: typeof preferences.lightPalette) =>
                  updatePreferences({ lightPalette })
                }
              >
                <SelectTrigger id={`${id}-lights`} className="w-36">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {LIGHT_PALETTES.map((palette) => (
                    <SelectItem key={palette} value={palette}>
                      {PALETTE_LABELS[palette]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}
        </>
      )}

      <Button
        type="button"
        variant="outline"
        size="sm"
        onClick={() => updatePreferences(DEFAULT_WINTER)}
      >
        Reset winter settings
      </Button>
    </div>
  );
}
