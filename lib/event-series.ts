export const weekdays = [
  'monday',
  'tuesday',
  'wednesday',
  'thursday',
  'friday',
  'saturday',
  'sunday',
] as const;
export type Weekday = (typeof weekdays)[number];
export type WeeklySeries = {
  id: number | string;
  weekInterval: number;
  start: string;
  end: string;
} & Record<Weekday, boolean>;

const stockholm = new Intl.DateTimeFormat('sv-SE', {
  timeZone: 'Europe/Stockholm',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});
export function schoolDay(value: string) {
  if (!value) return '';
  if (/^\d{4}-\d\d-\d\d(?:T\d\d:\d\d(?::\d\d)?)?$/.test(value)) return value.slice(0, 10);
  const date = new Date(value);
  return Number.isFinite(date.getTime()) ? stockholm.format(date).slice(0, 10) : '';
}
export function schoolMidnight(day: string) {
  // Stockholm is ahead of UTC. Sample just before midnight UTC to get the offset before any DST switch.
  const probe = new Date(day + 'T00:00:00Z');
  probe.setUTCHours(-1);
  const local = stockholm.format(probe);
  const offset = Date.parse(local.replace(' ', 'T') + 'Z') - probe.getTime();
  return new Date(Date.parse(day + 'T00:00:00Z') - offset).toISOString();
}
export function readWeeklySeries(raw: unknown): WeeklySeries | undefined {
  if (!raw || typeof raw !== 'object') return;
  const s = raw as Record<string, unknown>;
  const checked = (day: Weekday) =>
    [true, 1, '1', 'true'].includes(s[day] as boolean | number | string);
  if (
    !Number.isInteger(Number(s.weekInterval)) ||
    Number(s.weekInterval) < 1 ||
    typeof s.start !== 'string' ||
    typeof s.end !== 'string' ||
    !schoolDay(s.start) ||
    !schoolDay(s.end) ||
    !weekdays.some(checked)
  )
    return;
  return {
    id: typeof s.id === 'number' || typeof s.id === 'string' ? s.id : '',
    weekInterval: Number(s.weekInterval),
    start: s.start,
    end: s.end,
    ...Object.fromEntries(weekdays.map((day) => [day, checked(day)])),
  } as WeeklySeries;
}
