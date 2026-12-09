'use client';

import Link from 'next/link';
import { Lock, MessageSquare, Users } from 'lucide-react';

import { useAuth } from '@/lib/auth-context';
import { useConversations } from '@/lib/useMessages';
import { cn } from '@/lib/utils';
import type { WidgetSize } from '@/lib/widgets/types';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';

import {
  widgetDetailClassName,
  WidgetEmpty,
  widgetLinkClassName,
  widgetListClassName,
  WidgetLoading,
  widgetRowClassName,
  widgetTitleClassName,
} from './WidgetContent';

function relativeTime(timestamp: number) {
  const minutes = Math.floor((Date.now() - timestamp) / 60_000);
  if (minutes < 1) return 'Now';
  if (minutes < 60) return minutes + 'm';
  if (minutes < 1440) return Math.floor(minutes / 60) + 'h';
  return Math.floor(minutes / 1440) + 'd';
}

export default function MessagesWidget({ size }: { size: WidgetSize }) {
  const { session } = useAuth();
  const username = session?.userId ?? '';
  const { conversations, loading } = useConversations(username);

  if (loading) return <WidgetLoading />;
  if (!conversations.length)
    return <WidgetEmpty icon={MessageSquare}>No conversations yet.</WidgetEmpty>;

  return (
    <ul className={widgetListClassName}>
      {conversations
        .slice(0, size.endsWith('x1') ? 3 : size === '2x2' ? 5 : 8)
        .map((conversation) => {
          const isGroup = conversation.type === 'group';
          const otherUser = conversation.participantIds.find((id) => id !== username) ?? username;
          const name = isGroup
            ? conversation.groupName || 'Group'
            : conversation.participantNames?.[otherUser] || otherUser;
          const unread =
            Boolean(conversation.lastSenderUserId) &&
            conversation.lastSenderUserId !== username &&
            conversation.lastAt > (conversation.lastReadAt?.[username] ?? 0);
          const preview = conversation.lastMessage
            ? (conversation.lastSenderUserId === username ? 'You: ' : '') + conversation.lastMessage
            : 'No messages yet';

          return (
            <li key={conversation.id}>
              <Link
                href={'/messages?conv=' + encodeURIComponent(conversation.id)}
                className={cn(widgetRowClassName, widgetLinkClassName)}
              >
                <Avatar aria-hidden="true" className="size-8 shrink-0">
                  {!isGroup && (
                    <AvatarImage src={conversation.participantPfpUrls?.[otherUser]} alt="" />
                  )}
                  <AvatarFallback className="bg-brand-dim text-brand-strong text-xs">
                    {isGroup ? (
                      <Users className="size-4" />
                    ) : (
                      name
                        .split(/\s+/)
                        .map((word) => word[0])
                        .join('')
                        .slice(0, 2)
                        .toUpperCase()
                    )}
                  </AvatarFallback>
                </Avatar>
                <div className="min-w-0 flex-1">
                  <p className={cn(widgetTitleClassName, 'truncate', unread && 'font-semibold')}>
                    {name}
                  </p>
                  <div
                    className={cn(widgetDetailClassName, 'mt-1 flex min-w-0 items-center gap-1')}
                  >
                    {conversation.encrypted && (
                      <Lock aria-label="Encrypted" className="size-3.5 shrink-0" />
                    )}
                    <p className="truncate">{preview}</p>
                  </div>
                </div>
                <div className="text-muted-foreground flex shrink-0 flex-col items-end gap-0.5 text-xs">
                  {conversation.lastAt > 0 && (
                    <time dateTime={new Date(conversation.lastAt).toISOString()}>
                      {relativeTime(conversation.lastAt)}
                    </time>
                  )}
                  {unread && <span className="text-brand-strong font-semibold">Unread</span>}
                </div>
              </Link>
            </li>
          );
        })}
    </ul>
  );
}
