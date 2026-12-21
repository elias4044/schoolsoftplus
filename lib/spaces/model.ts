export type ProjectRole = 'owner' | 'editor' | 'commenter' | 'viewer';
export const canEdit = (role: string) => role === 'owner' || role === 'editor';
export const kinds = [
  'sticky',
  'note',
  'deck',
  'assignment',
  'tasks',
  'results',
  'countdown',
  'whiteboard',
  'resource',
  'file',
  'calculator',
  'formula',
  'history',
  'timer',
  'actions',
  'timeline',
  'code',
  'map',
  'quiz',
  'summary',
] as const;
export type Kind = (typeof kinds)[number];
export type Mode = 'free' | 'grid' | 'compact';
export type Box = { x: number; y: number; w: number; h: number; z?: number };
export type Card = {
  id: string;
  kind: Kind;
  title: string;
  text?: string;
  ref?: string;
  topic?: string;
  color?: string;
  locked?: boolean;
  pinned?: boolean;
  collapsed?: boolean;
  rotation?: number;
  group?: string;
  archived?: boolean;
  layout?: Partial<Record<Mode, Box>>;
  data?: Record<string, unknown>;
};
export type Edge = {
  id: string;
  from: string;
  to: string;
  label: string;
  color?: string;
  arrow?: boolean;
};
export type Topic = {
  id: string;
  name: string;
  description?: string;
  color?: string;
  icon?: string;
  archived?: boolean;
  year?: string;
  settings?: Settings;
};
export type Settings = {
  mode?: Mode;
  locked?: boolean;
  snap?: boolean;
  minimap?: boolean;
  lines?: 'always' | 'hover' | 'selection' | 'hidden';
  spacing?: number;
  accent?: string;
  background?: string;
  radius?: number;
  privacy?: boolean;
  tracking?: boolean;
  [key: string]: unknown;
};
export type Activity = {
  id: string;
  at: number;
  label: string;
  card?: string;
  topic?: string;
  minutes?: number;
  correct?: number;
  total?: number;
  lesson?: string;
};
export type Board = {
  cards: Card[];
  edges: Edge[];
  topics: Topic[];
  settings: Settings;
  activity: Activity[];
};
export type WidgetProps = {
  card: Card;
  update: (patch: Partial<Card>) => void;
  expanded: boolean;
  readOnly: boolean;
  subjectId: string;
  shared: boolean;
  open: (id: string) => void;
  add: (kind: Kind, patch?: Partial<Card>) => void;
  log: (label: string) => void;
  board: Board;
};
export const emptyBoard = (): Board => ({
  cards: [],
  edges: [],
  topics: [],
  settings: {},
  activity: [],
});
export const uid = () => crypto.randomUUID() as string;
