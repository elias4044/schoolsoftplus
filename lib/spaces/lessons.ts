import type { Subject } from '@/lib/cache/subjects';
import { toMinutes, type Lesson } from '@/lib/schedule-utils';

const norm = (s: string) => s.toLowerCase().trim().replace(/\s+/g, ' ');
type Meeting = Pick<Lesson, 'name' | 'teachingGroup' | 'subject'>;
export function meetingKey(m: Meeting) {
  return JSON.stringify([norm(m.name), norm(m.teachingGroup ?? '')]);
}
export type MatchMode = 'smart' | 'exact' | 'manual';

// Keep the original meeting key stable so existing overrides still win.
const aliases = [
  'mathematics maths math matematik ma matte',
  'english engelska eng en',
  'swedish svenska sve sv',
  'sva swedishasasecondlanguage swedishassecondlanguage svenskaandrasprak',
  'biology biologi bio bi',
  'chemistry kemi kem ke',
  'physics fysik fys fy',
  'science naturorientering no',
  'socialstudies samhallsorientering so',
  'history historia hist hi',
  'geography geografi geo ge',
  'religion religionskunskap re rel',
  'civics samhallskunskap sh samhallslara',
  'technology teknik tk tek',
  'music musik mu',
  'art bild bl',
  'crafts slojd sl',
  'pe idrott idrotthalsa physicaleducation idh',
  'homeeconomics hemkonsumentkunskap hkk hk',
  'spanish spanska spa sp',
  'french franska fra fr',
  'german tyska ger ty',
  'modernlanguages modernasprak mlspr',
  'programming programmering',
].map((row) => row.split(' '));
const canonical = new Map(aliases.flatMap((row) => row.map((word) => [word, row[0]] as const)));
const clean = (value: string) =>
  norm(value)
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/(\p{L})(\d)/gu, '$1 $2')
    .replace(/(\d)(\p{L})/gu, '$1 $2')
    .replace(/[^\p{L}\d]+/gu, ' ')
    .trim();
const ignored = new Set([
  'class',
  'klass',
  'grade',
  'year',
  'ak',
  'arskurs',
  'group',
  'grupp',
  'lesson',
  'lektion',
  'lab',
  'the',
  'and',
  'och',
  'for',
  'som',
  'ies',
  'pass',
]);
function details(value: string) {
  const words = clean(value)
    .split(' ')
    .filter((w) => w.length > 1 && !ignored.has(w) && !/^\d+$/.test(w));
  const joined = words.join('');
  const subject = canonical.get(joined);
  const keys = new Set(subject ? [subject] : words.map((w) => canonical.get(w) ?? w));
  if (keys.has('moderna') && keys.has('sprak')) {
    keys.delete('moderna');
    keys.delete('sprak');
  }
  if (keys.has('modern') && keys.has('languages')) {
    keys.delete('modern');
    keys.delete('languages');
  }
  if (keys.size > 1) keys.delete('modernlanguages');
  return keys;
}
export function resolveSubject(
  m: Meeting,
  subjects: Subject[],
  links: Record<string, string>,
  mode: MatchMode = 'smart'
): Subject | undefined {
  const id = links[meetingKey(m)];
  if (id === 'none') return;
  const linked = subjects.find((s) => String(s.id) === id);
  if (linked) return linked;
  if (mode === 'manual') return;
  if (mode === 'smart' && m.subject?.trim() && norm(m.subject) !== norm(m.name)) {
    const hinted = resolveSubject(
      { name: m.subject, teachingGroup: m.teachingGroup },
      subjects,
      {},
      mode
    );
    if (hinted) return hinted;
  }
  if (!m.name.trim()) return;
  const exact = subjects.filter((s) => norm(s.subject) === norm(m.name));
  if (exact.length === 1) return exact[0];
  if (mode === 'exact') return;
  const lesson = details(m.name);
  const knownLesson = [...lesson].some((w) => canonical.has(w));
  const group = details(m.teachingGroup ?? '');
  const context = ' ' + clean(m.name + ' ' + (m.teachingGroup ?? '')) + ' ';
  let best = 0,
    winner: Subject | undefined;
  for (const s of exact.length ? exact : subjects) {
    const keys = details(s.subject);
    if (!keys.size) continue;
    const matches = [...keys].filter((w) => lesson.has(w));
    const byGroup = [...keys].some((w) => canonical.has(w) && group.has(w));
    let score =
      matches.length === keys.size
        ? 80
        : matches.some((w) => canonical.has(w))
          ? 60
          : byGroup && !knownLesson
            ? 40
            : 0;
    if (!score) continue;
    if (byGroup) score += 5;
    const codes = clean(s.subject).match(/\b\d+\s*[a-z]?\b/g) ?? [];
    if (codes.some((code) => context.includes(' ' + code.trim() + ' '))) score += 10;
    else if (codes.length && /\d/.test(context)) continue;
    if (score > best) {
      best = score;
      winner = s;
    } else if (score === best) winner = undefined;
  }
  return winner;
}
export function meetings(rows: Lesson[]) {
  return rows
    .filter(
      (r) =>
        !r.allDay && r.status !== 3 && (!r.category || r.category === 'lesson') && r.end > r.start
    )
    .sort((a, b) => (a.date + a.start).localeCompare(b.date + b.start));
}
const stockholm = new Intl.DateTimeFormat('sv-SE', {
  timeZone: 'Europe/Stockholm',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});
export function schoolTime(now: Date) {
  const [day, time] = stockholm.format(now).split(' ');
  return { day, minutes: toMinutes(time) };
}
export function clock(l: Lesson, now: Date) {
  const local = schoolTime(now);
  const delta =
    Math.round((Date.parse(l.date) - Date.parse(local.day)) / 86400000) * 1440 - local.minutes;
  const start = delta + toMinutes(l.start),
    end = delta + toMinutes(l.end);
  return { start, end, live: start <= 0 && end > 0, duration: end - start };
}
export function current(rows: Lesson[], now: Date) {
  return meetings(rows).find((l) => clock(l, now).end > 0);
}
export function subjectOptions(subjects: Subject[]) {
  return Object.fromEntries(
    subjects.map((s) => [
      String(s.id),
      s.subject +
        (subjects.some((t) => s.id !== t.id && t.subject === s.subject) ? ' · ' + s.id : ''),
    ])
  );
}
