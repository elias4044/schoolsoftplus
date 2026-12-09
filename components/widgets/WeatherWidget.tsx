'use client';

import { localAccountKey } from '@/lib/browser-accounts';

import { useCallback, useEffect, useId, useRef, useState } from 'react';
import {
  AlertCircle,
  Cloud,
  CloudDrizzle,
  CloudFog,
  CloudLightning,
  CloudRain,
  CloudSnow,
  CloudSun,
  Droplets,
  MapPin,
  Moon,
  Navigation,
  RefreshCw,
  Search,
  Sun,
  Thermometer,
  Wind,
  X,
} from 'lucide-react';

import { cn } from '@/lib/utils';
import { menuIconButtonClassName } from '@/components/ui/menu-styles';

import { WidgetLoading } from './WidgetContent';

interface WeatherData {
  city: string;
  country: string;
  temp: number;
  feelsLike: number;
  humidity: number;
  windSpeed: number;
  condition: string;
  description: string;
  isDay: boolean;
}

const conditionIcons = {
  Clouds: Cloud,
  Rain: CloudRain,
  Drizzle: CloudDrizzle,
  Thunderstorm: CloudLightning,
  Snow: CloudSnow,
  Mist: CloudFog,
  Fog: CloudFog,
  Haze: CloudFog,
};

const storageKey = 'ssp_weather_city';
const controlClass = cn(menuIconButtonClassName, 'size-8 rounded-md');
const actionClass =
  'text-brand-strong hover:bg-brand-dim focus-visible:ring-ring inline-flex min-h-8 items-center gap-1.5 rounded-md px-2 text-xs font-medium outline-none focus-visible:ring-2';

export default function WeatherWidget() {
  const [data, setData] = useState<WeatherData | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState('');
  const [searching, setSearching] = useState(false);
  const requestId = useRef(0);
  const lastParams = useRef('');
  const searchButton = useRef<HTMLButtonElement>(null);
  const cityInputId = useId();

  const fetchWeather = useCallback(async (params: string, id = ++requestId.current) => {
    lastParams.current = params;
    setLoading(true);
    setError('');

    try {
      const response = await fetch('/api/weather?' + params);
      const result = await response.json();
      if (!response.ok || !result.success)
        throw new Error(result.error || 'Weather could not be loaded.');
      if (id === requestId.current) setData(result.data);
    } catch (failure) {
      if (id === requestId.current) {
        setError(failure instanceof Error ? failure.message : 'Weather could not be loaded.');
      }
    } finally {
      if (id === requestId.current) setLoading(false);
    }
  }, []);

  const requestLocation = useCallback(
    (explicit: boolean) => {
      if (!navigator.geolocation) return;
      const id = ++requestId.current;
      setLoading(true);
      setError('');
      navigator.geolocation.getCurrentPosition(
        ({ coords }) => {
          if (id !== requestId.current) return;
          localStorage.removeItem(localAccountKey(storageKey));
          void fetchWeather('lat=' + coords.latitude + '&lon=' + coords.longitude, id);
        },
        () => {
          if (id !== requestId.current) return;
          if (explicit) setError('Location unavailable. Search for your city.');
          setLoading(false);
        },
        { timeout: 8000 }
      );
    },
    [fetchWeather]
  );

  useEffect(() => {
    const start = window.setTimeout(() => {
      const saved = localStorage.getItem(localAccountKey(storageKey));
      if (saved) void fetchWeather('city=' + encodeURIComponent(saved));
      else if (navigator.geolocation) requestLocation(false);
      else setLoading(false);
    }, 0);
    return () => {
      window.clearTimeout(start);
      requestId.current += 1;
    };
  }, [fetchWeather, requestLocation]);

  function handleSearch(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const city = query.trim();
    if (!city) return;
    setSearching(false);
    setQuery('');
    localStorage.setItem(localAccountKey(storageKey), city);
    void fetchWeather('city=' + encodeURIComponent(city));
  }

  function clearLocation() {
    requestId.current += 1;
    lastParams.current = '';
    localStorage.removeItem(localAccountKey(storageKey));
    setData(null);
    setError('');
    setLoading(false);
  }

  const WeatherIcon =
    data?.condition === 'Clear'
      ? data.isDay
        ? Sun
        : Moon
      : (conditionIcons[data?.condition as keyof typeof conditionIcons] ?? CloudSun);

  if (searching) {
    return (
      <form onSubmit={handleSearch} className="flex flex-wrap items-center gap-1.5 py-2">
        <label className="sr-only" htmlFor={cityInputId}>
          City
        </label>
        <input
          id={cityInputId}
          autoFocus
          autoComplete="off"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="City name"
          className="border-input bg-background focus-visible:ring-ring min-h-9 min-w-0 flex-1 rounded-md border px-2.5 text-sm outline-none focus-visible:ring-2"
        />
        <button type="submit" className={actionClass}>
          Search
        </button>
        <button
          type="button"
          aria-label="Close city search"
          onClick={() => {
            setSearching(false);
            requestAnimationFrame(() => searchButton.current?.focus());
          }}
          className={controlClass}
        >
          <X aria-hidden="true" className="size-4" />
        </button>
      </form>
    );
  }

  if (loading && !data) return <WidgetLoading rows={1} />;

  if (error || !data) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-1 overflow-y-auto text-center">
        <p
          className="text-muted-foreground flex items-center gap-1.5 text-xs"
          role={error ? 'status' : undefined}
        >
          {error ? (
            <AlertCircle aria-hidden="true" className="size-4 shrink-0" />
          ) : (
            <MapPin aria-hidden="true" className="size-4 shrink-0" />
          )}
          {error || 'Choose a location for weather.'}
        </p>
        <div className="flex flex-wrap justify-center gap-1">
          <button type="button" onClick={() => requestLocation(true)} className={actionClass}>
            <Navigation aria-hidden="true" className="size-3.5" /> Use location
          </button>
          <button
            ref={searchButton}
            type="button"
            onClick={() => setSearching(true)}
            className={actionClass}
          >
            <Search aria-hidden="true" className="size-3.5" /> Search city
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="flex h-full min-h-0 flex-col gap-2 overflow-y-auto overscroll-contain">
      <div className="flex items-start justify-between gap-1">
        <div className="flex min-w-0 items-center gap-2.5">
          <WeatherIcon
            aria-hidden="true"
            className="text-brand-strong size-8 shrink-0"
            strokeWidth={1.5}
          />
          <div className="min-w-0">
            <p className="text-foreground text-2xl leading-none font-semibold tabular-nums">
              {Math.round(data.temp)}
              {'\u00b0'}C
            </p>
            <p className="text-foreground mt-1 text-xs font-medium capitalize">
              {data.description}
            </p>
            <p className="text-muted-foreground mt-0.5 flex items-center gap-1 text-xs">
              <MapPin aria-hidden="true" className="size-3 shrink-0" />
              <span className="truncate">
                {[data.city, data.country].filter(Boolean).join(', ')}
              </span>
            </p>
          </div>
        </div>
        <div className="flex shrink-0">
          <button
            ref={searchButton}
            type="button"
            title="Search city"
            aria-label="Search city"
            className={controlClass}
            onClick={() => setSearching(true)}
          >
            <Search aria-hidden="true" className="size-4" />
          </button>
          <button
            type="button"
            title="Refresh weather"
            aria-label="Refresh weather"
            disabled={loading}
            className={controlClass}
            onClick={() => void fetchWeather(lastParams.current)}
          >
            <RefreshCw
              aria-hidden="true"
              className={cn('size-4', loading && 'motion-safe:animate-spin')}
            />
          </button>
          <button
            type="button"
            title="Clear location"
            aria-label="Clear weather location"
            className={controlClass}
            onClick={clearLocation}
          >
            <X aria-hidden="true" className="size-4" />
          </button>
        </div>
      </div>
      <dl className="border-border/60 text-muted-foreground flex flex-wrap gap-x-3 gap-y-1 border-t pt-2 text-xs">
        <div className="flex items-center gap-1">
          <dt className="sr-only">Feels like</dt>
          <Thermometer aria-hidden="true" className="size-3.5" />
          <dd>
            {Math.round(data.feelsLike)}
            {'\u00b0'}C
          </dd>
        </div>
        <div className="flex items-center gap-1">
          <dt className="sr-only">Humidity</dt>
          <Droplets aria-hidden="true" className="size-3.5" />
          <dd>{data.humidity}%</dd>
        </div>
        <div className="flex items-center gap-1">
          <dt className="sr-only">Wind speed</dt>
          <Wind aria-hidden="true" className="size-3.5" />
          <dd>{data.windSpeed} km/h</dd>
        </div>
      </dl>
    </div>
  );
}
