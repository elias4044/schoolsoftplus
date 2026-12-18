import {
  Atom,
  BookOpen,
  Brain,
  Calculator,
  Code2,
  Compass,
  FlaskConical,
  Globe,
  Hash,
  Layers,
  Microscope,
  Music,
  PenLine,
  Star,
  Trophy,
  Zap,
  type LucideIcon,
} from 'lucide-react';

import type { DeckColor } from '@/app/api/lib/flashcardsDb';

export const COLORS: Record<DeckColor, { from: string; to: string; badge: string }> = {
  violet: {
    from: 'oklch(0.65 0.22 278)',
    to: 'oklch(0.55 0.25 295)',
    badge: 'oklch(0.65 0.22 278 / 18%)',
  },
  rose: {
    from: 'oklch(0.68 0.22 10)',
    to: 'oklch(0.58 0.26 340)',
    badge: 'oklch(0.68 0.22 10 / 18%)',
  },
  amber: {
    from: 'oklch(0.78 0.17 75)',
    to: 'oklch(0.68 0.20 55)',
    badge: 'oklch(0.78 0.17 75 / 18%)',
  },
  emerald: {
    from: 'oklch(0.70 0.18 148)',
    to: 'oklch(0.60 0.22 165)',
    badge: 'oklch(0.70 0.18 148 / 18%)',
  },
  sky: {
    from: 'oklch(0.72 0.17 220)',
    to: 'oklch(0.62 0.22 240)',
    badge: 'oklch(0.72 0.17 220 / 18%)',
  },
  slate: {
    from: 'oklch(0.60 0.04 255)',
    to: 'oklch(0.48 0.05 265)',
    badge: 'oklch(0.60 0.04 255 / 18%)',
  },
};

export const COLOR_OPTIONS: { id: DeckColor; label: string }[] = [
  { id: 'violet', label: 'Violet' },
  { id: 'rose', label: 'Rose' },
  { id: 'amber', label: 'Amber' },
  { id: 'emerald', label: 'Emerald' },
  { id: 'sky', label: 'Sky' },
  { id: 'slate', label: 'Slate' },
];

type DeckIconName =
  | 'book'
  | 'brain'
  | 'flask'
  | 'calculator'
  | 'globe'
  | 'music'
  | 'code'
  | 'star'
  | 'zap'
  | 'trophy'
  | 'compass'
  | 'atom'
  | 'microscope'
  | 'layers'
  | 'pen'
  | 'hash';

const DECK_ICON_MAP: Record<DeckIconName, LucideIcon> = {
  book: BookOpen,
  brain: Brain,
  flask: FlaskConical,
  calculator: Calculator,
  globe: Globe,
  music: Music,
  code: Code2,
  star: Star,
  zap: Zap,
  trophy: Trophy,
  compass: Compass,
  atom: Atom,
  microscope: Microscope,
  layers: Layers,
  pen: PenLine,
  hash: Hash,
};

export const DECK_ICON_OPTIONS = Object.keys(DECK_ICON_MAP) as DeckIconName[];

export function getDeckIcon(name: string): LucideIcon {
  return Object.hasOwn(DECK_ICON_MAP, name) ? DECK_ICON_MAP[name as DeckIconName] : BookOpen;
}

export function Stack({ deck }: { deck?: { color: DeckColor; emoji: string } }) {
  const theme = COLORS[deck?.color ?? 'violet'];
  const Icon = getDeckIcon(deck?.emoji ?? 'layers');
  return (
    <div aria-hidden className="relative my-2 ml-1 h-14 w-[4.5rem] shrink-0">
      {[-14, -6, 4].map((angle, i) => (
        <div
          key={angle}
          className="absolute inset-0 grid place-items-center rounded-xl border border-white/40 text-white shadow-sm motion-safe:transition-transform motion-safe:group-hover:last:translate-x-1"
          style={{
            background: i === 2 ? theme.to : theme.from,
            opacity: 0.4 + i * 0.3,
            transform:
              'translate(' + (i - 1) * 4 + 'px,' + (i - 1) * 4 + 'px) rotate(' + angle + 'deg)',
          }}
        >
          {i === 2 && (
            <>
              <Icon size={25} strokeWidth={1.7} />
              <span className="absolute top-2 left-2 size-1 rounded-full bg-white/70" />
              <span className="absolute right-2 bottom-2 size-1 rounded-full bg-white/70" />
            </>
          )}
        </div>
      ))}
    </div>
  );
}
