'use client';

import * as React from 'react';
import { ChevronRight } from 'lucide-react';
import { ContextMenu as Primitive } from 'radix-ui';

import { cn } from '@/lib/utils';

import { menuItemClassName, menuMotionClassName, menuSurfaceClassName } from './menu-styles';

export const ContextMenu = Primitive.Root;
export const ContextMenuTrigger = Primitive.Trigger;
export const ContextMenuSub = Primitive.Sub;
export function ContextMenuSubTrigger({ children }: React.PropsWithChildren) {
  return (
    <Primitive.SubTrigger
      className={cn(menuItemClassName, 'data-[state=open]:bg-accent sm:min-h-9 sm:py-1.5')}
    >
      {children}
      <ChevronRight className="ml-auto" aria-hidden />
    </Primitive.SubTrigger>
  );
}
export function ContextMenuSubContent({
  className,
  ...props
}: React.ComponentProps<typeof Primitive.SubContent>) {
  return (
    <Primitive.Portal>
      <Primitive.SubContent
        data-slot="context-menu-sub-content"
        collisionPadding={8}
        className={cn(
          menuSurfaceClassName,
          menuMotionClassName,
          'z-[101] max-h-[min(26rem,var(--radix-context-menu-content-available-height))] w-[clamp(9rem,var(--radix-context-menu-content-available-width),13rem)] origin-(--radix-context-menu-content-transform-origin) overflow-y-auto overscroll-contain border',
          className
        )}
        {...props}
      />
    </Primitive.Portal>
  );
}
export function ContextMenuContent({
  className,
  ...props
}: React.ComponentProps<typeof Primitive.Content>) {
  return (
    <Primitive.Portal>
      <Primitive.Content
        data-slot="context-menu-content"
        collisionPadding={8}
        className={cn(
          menuSurfaceClassName,
          menuMotionClassName,
          'z-[100] max-h-(--radix-context-menu-content-available-height) max-w-[calc(100vw-1rem)] min-w-52 origin-(--radix-context-menu-content-transform-origin) overflow-auto overscroll-contain border',
          className
        )}
        {...props}
      />
    </Primitive.Portal>
  );
}
export function ContextMenuItem({
  className,
  ...props
}: React.ComponentProps<typeof Primitive.Item>) {
  return (
    <Primitive.Item
      data-slot="context-menu-item"
      className={cn(menuItemClassName, 'sm:min-h-9 sm:py-1.5', className)}
      {...props}
    />
  );
}
export function ContextMenuLabel(props: React.ComponentProps<typeof Primitive.Label>) {
  return (
    <Primitive.Label
      className="text-muted-foreground truncate px-3 py-1.5 text-xs font-medium"
      {...props}
    />
  );
}
export function ContextMenuSeparator() {
  return <Primitive.Separator className="bg-border my-1 h-px" />;
}
