import type { ApiDay } from '@/lib/cache/lunch';
import { DAYS, localDateKey } from '@/lib/schedule-utils';

export type MealFilter = 'all' | 'veg';
export interface Meal {
  label: string;
  text: string;
  veg: boolean;
}
export interface MenuDay {
  key: string;
  name: string;
  date: string;
  meals: Meal[];
  published: boolean;
  empty: string;
}

const vegLabel =
  /^(?:dagens\s+)?(?:veg|vegetarisk[at]?|vegetarian|vegan(?:sk[at]?)?)(?=\s|[.:/-]|$)/i;

export function menuDays(monday: Date, data: ApiDay[], filter: MealFilter): MenuDay[] {
  return DAYS.map((name, i) => {
    const day = new Date(monday);
    day.setDate(day.getDate() + i);
    const dishes = data.find((d) => d.dayId === i + 1)?.dishes ?? [];
    const meals = dishes.flatMap((d) => {
      const label = d.dishType?.trim() ?? '';
      return (d.dish ?? '')
        .split(/\r?\n[ \t]*\r?\n/)
        .map((s) => s.replace(/\s+/g, ' ').trim())
        .filter(Boolean)
        .map((text) => ({ label, text, veg: vegLabel.test(label) || vegLabel.test(text) }));
    });
    return {
      name,
      key: localDateKey(day),
      date: day.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }),
      meals: filter === 'veg' ? meals.filter((m) => m.veg) : meals,
      published: meals.length > 0,
      empty: meals.length ? 'No veg option marked' : 'No menu listed',
    };
  });
}

export function mealText(meal: Meal) {
  return [meal.label, meal.text].filter(Boolean).join(' — ');
}
export function menuText(title: string, days: MenuDay[]) {
  return [
    title,
    ...days.map((d) =>
      [
        d.name + ' · ' + d.date,
        ...(d.meals.length ? d.meals.map((m) => '• ' + mealText(m)) : [d.empty]),
      ].join('\n')
    ),
  ].join('\n\n');
}

function calendarText(s: string) {
  return s.replace(/([\\;,])/g, '\\$1').replace(/\r\n?|\n/g, '\\n');
}

function fold(line: string) {
  const encoder = new TextEncoder();
  let result = '',
    length = 0;
  for (const char of line) {
    const bytes = encoder.encode(char).length;
    if (length + bytes > 75) {
      result += '\r\n ';
      length = 1;
    }
    result += char;
    length += bytes;
  }
  return result;
}

export function menuCalendar(days: MenuDay[]) {
  const stamp = new Date().toISOString().replace(/[-:]/g, '').split('.')[0] + 'Z';
  return (
    [
      'BEGIN:VCALENDAR',
      'VERSION:2.0',
      'PRODID:-//SchoolSoft+//Lunch//EN',
      ...days
        .filter((day) => day.meals.length)
        .flatMap((day) => [
          'BEGIN:VEVENT',
          'UID:lunch-' + day.key + '@schoolsoftplus',
          'DTSTAMP:' + stamp,
          'DTSTART;VALUE=DATE:' + day.key.replaceAll('-', ''),
          'TRANSP:TRANSPARENT',
          'SUMMARY:' + calendarText('Lunch · ' + day.meals[0].text),
          'DESCRIPTION:' + calendarText(day.meals.map(mealText).join('\n')),
          'END:VEVENT',
        ]),
      'END:VCALENDAR',
    ]
      .map(fold)
      .join('\r\n') + '\r\n'
  );
}
