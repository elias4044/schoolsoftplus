import type { LucideIcon } from 'lucide-react';
import {
  CalendarDays,
  ClipboardList,
  CloudSun,
  MessageSquare,
  Newspaper,
  StickyNote,
  Timer,
  UtensilsCrossed,
} from 'lucide-react';

import type { WidgetId, WidgetSize } from './types';

export interface WidgetMeta {
  id: WidgetId;
  label: string;
  description: string;
  icon: LucideIcon;
  href?: string;
  defaultSize: WidgetSize;
  allowedSizes: WidgetSize[];
}

export const WIDGET_REGISTRY: Record<WidgetId, WidgetMeta> = {
  homework: {
    id: 'homework',
    label: 'Assignments',
    description: 'Assignments and tasks due this week from SchoolSoft.',
    icon: ClipboardList,
    href: '/subjects',
    defaultSize: '2x2',
    allowedSizes: ['2x1', '2x2', '4x1', '4x2'],
  },
  schedule: {
    id: 'schedule',
    label: "Today's Schedule",
    description: "Today's lessons at a glance.",
    icon: CalendarDays,
    href: '/schedule',
    defaultSize: '2x2',
    allowedSizes: ['1x2', '2x2', '2x1', '4x2'],
  },
  notes: {
    id: 'notes',
    label: 'Notes',
    description: 'Personal notes stored in the cloud.',
    icon: StickyNote,
    href: '/notes',
    defaultSize: '2x2',
    allowedSizes: ['1x2', '2x2', '2x1'],
  },
  lunch: {
    id: 'lunch',
    label: 'Lunch Menu',
    description: "This week's school lunch menu.",
    icon: UtensilsCrossed,
    href: '/lunch',
    defaultSize: '2x2',
    allowedSizes: ['1x2', '2x2', '4x2'],
  },
  news: {
    id: 'news',
    label: 'News',
    description: 'Latest news from school.',
    icon: Newspaper,
    href: '/news',
    defaultSize: '2x2',
    allowedSizes: ['2x2', '4x2'],
  },
  weather: {
    id: 'weather',
    label: 'Weather',
    description: 'Current weather for your location or a searched city.',
    icon: CloudSun,
    defaultSize: '2x1',
    allowedSizes: ['1x1', '2x1', '2x2', '4x1'],
  },
  countdown: {
    id: 'countdown',
    label: 'Countdown',
    description: 'Live countdowns to your events, exams and important dates.',
    icon: Timer,
    href: '/countdown',
    defaultSize: '2x1',
    allowedSizes: ['1x1', '2x1', '4x1', '2x2', '4x2'],
  },
  messages: {
    id: 'messages',
    label: 'Messages',
    description: 'Latest conversations and unread messages.',
    icon: MessageSquare,
    href: '/messages',
    defaultSize: '2x2',
    allowedSizes: ['2x1', '2x2', '4x2'],
  },
};

// Human-readable size labels
export const SIZE_LABELS: Record<WidgetSize, string> = {
  '1x1': 'Tiny',
  '2x1': 'Wide (short)',
  '4x1': 'Full-width (short)',
  '1x2': 'Narrow',
  '2x2': 'Medium',
  '4x2': 'Full-width',
};

// Convert size token → Tailwind col/row span classes (on a 4-col grid)
export function sizeToClasses(size: WidgetSize): string {
  const map: Record<WidgetSize, string> = {
    '1x1': 'col-span-1 row-span-1',
    '2x1': 'row-span-1 xl:col-span-2',
    '4x1': 'row-span-1 lg:col-span-2 xl:col-span-4',
    '1x2': 'col-span-1 row-span-2',
    '2x2': 'row-span-2 xl:col-span-2',
    '4x2': 'row-span-2 lg:col-span-2 xl:col-span-4',
  };
  return map[size] ?? 'row-span-2 xl:col-span-2';
}
