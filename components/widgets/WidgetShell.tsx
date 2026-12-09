'use client';

import Link from 'next/link';
import { useSortable } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { AnimatePresence, motion } from 'framer-motion';
import { ArrowUpRight, ChevronDown, GripVertical, X } from 'lucide-react';

import { cn } from '@/lib/utils';
import { SIZE_LABELS, sizeToClasses, WIDGET_REGISTRY } from '@/lib/widgets/registry';
import type { WidgetInstance, WidgetSize } from '@/lib/widgets/types';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { menuIconButtonClassName } from '@/components/ui/menu-styles';

import { WidgetErrorBoundary } from './WidgetErrorBoundary';

interface Props {
  instance: WidgetInstance;
  children: React.ReactNode;
  onResize: (id: string, size: WidgetSize) => void;
  onRemove: (id: string) => void;
  editing: boolean;
}

export function WidgetShell({ instance, children, onResize, onRemove, editing }: Props) {
  const meta = WIDGET_REGISTRY[instance.widgetId];
  const Icon = meta.icon;

  const {
    attributes,
    listeners,
    setNodeRef,
    setActivatorNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({
    id: instance.instanceId,
    disabled: !editing,
  });

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
    zIndex: isDragging ? 50 : undefined,
  };

  const gridClass = sizeToClasses(instance.size);

  return (
    <div
      ref={setNodeRef}
      style={style}
      className={cn(
        gridClass,
        'border-border bg-card relative flex min-h-0 min-w-0 flex-col rounded-2xl border',
        isDragging && 'ring-primary/40 opacity-60 ring-2'
      )}
    >
      {/* Edit-mode overlay controls */}
      <AnimatePresence>
        {editing && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="ring-primary/30 pointer-events-none absolute inset-0 z-10 rounded-2xl ring-1"
          />
        )}
      </AnimatePresence>

      {/* Header */}
      <div className="border-border/70 flex min-h-13 shrink-0 items-center gap-2 border-b px-3">
        {/* Drag handle — only visible in edit mode */}
        <AnimatePresence>
          {editing && (
            <motion.button
              initial={{ opacity: 0, width: 0 }}
              animate={{ opacity: 1, width: 'auto' }}
              exit={{ opacity: 0, width: 0 }}
              className={cn(
                menuIconButtonClassName,
                'size-8 cursor-grab touch-none rounded-md active:cursor-grabbing'
              )}
              aria-label={`Move ${meta.label}`}
              {...attributes}
              ref={setActivatorNodeRef}
              {...listeners}
            >
              <GripVertical className="h-3.5 w-3.5" />
            </motion.button>
          )}
        </AnimatePresence>

        <div
          className={cn(
            'bg-brand-dim text-brand-strong grid size-7 shrink-0 place-items-center rounded-lg',
            editing && 'hidden'
          )}
        >
          <Icon aria-hidden="true" className="size-4" />
        </div>
        <h2
          className="text-foreground min-w-0 flex-1 truncate text-sm font-semibold"
          title={meta.label}
        >
          {meta.label}
        </h2>
        {meta.href && !editing && (
          <Link
            href={meta.href}
            aria-label={'Open ' + meta.label}
            title={'Open ' + meta.label}
            className={menuIconButtonClassName}
          >
            <ArrowUpRight aria-hidden="true" className="size-4" />
          </Link>
        )}

        {/* Size picker */}
        <AnimatePresence>
          {editing && (
            <motion.div
              initial={{ opacity: 0, scale: 0.9 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.9 }}
              className="relative"
            >
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <button
                    aria-label={`Resize ${meta.label}`}
                    className="text-muted-foreground hover:bg-accent hover:text-foreground focus-visible:ring-ring flex h-8 items-center gap-1 rounded-md px-1.5 text-xs outline-none focus-visible:ring-2"
                  >
                    {instance.size}
                    <ChevronDown className="size-3.5" />
                  </button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end">
                  <DropdownMenuLabel>Widget size</DropdownMenuLabel>
                  <DropdownMenuRadioGroup
                    value={instance.size}
                    onValueChange={(size) => onResize(instance.instanceId, size as WidgetSize)}
                  >
                    {meta.allowedSizes.map((size) => (
                      <DropdownMenuRadioItem key={size} value={size}>
                        {SIZE_LABELS[size]}
                        <span className="text-muted-foreground ml-auto text-xs">{size}</span>
                      </DropdownMenuRadioItem>
                    ))}
                  </DropdownMenuRadioGroup>
                </DropdownMenuContent>
              </DropdownMenu>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Remove button */}
        <AnimatePresence>
          {editing && (
            <motion.button
              initial={{ opacity: 0, scale: 0.8 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.8 }}
              onClick={() => onRemove(instance.instanceId)}
              className={cn(menuIconButtonClassName, 'hover:text-destructive size-8 rounded-md')}
              aria-label={`Remove ${meta.label}`}
            >
              <X className="h-3.5 w-3.5" />
            </motion.button>
          )}
        </AnimatePresence>
      </div>

      {/* Content */}
      <div className="min-h-0 flex-1 overflow-hidden px-3 py-2">
        <WidgetErrorBoundary widgetId={instance.widgetId}>{children}</WidgetErrorBoundary>
      </div>
    </div>
  );
}
