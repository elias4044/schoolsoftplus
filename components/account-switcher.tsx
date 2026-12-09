'use client';

import { useState } from 'react';
import Link from 'next/link';
import { ArrowLeftRight, Check, ChevronDown, LogOut, UserPlus, UserRound } from 'lucide-react';

import { MAX_SAVED_ACCOUNTS, type SavedAccount } from '@/lib/account-contract';
import { useAuth } from '@/lib/auth-context';
import { accountFetch } from '@/lib/browser-accounts';
import { cn } from '@/lib/utils';
import { Avatar, AvatarFallback } from '@/components/ui/avatar';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuPortal,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';

function AccountAvatar({ name, sidebar = false }: { name: string; sidebar?: boolean }) {
  const initials = name
    .trim()
    .split(/[.\s]+/)
    .slice(0, 2)
    .map((part) => part[0])
    .join('')
    .toUpperCase();
  return (
    <Avatar className={cn('size-8 shrink-0', sidebar && 'ring-brand/30 ring-1')}>
      <AvatarFallback
        className={cn(
          'text-brand-strong text-xs font-semibold',
          sidebar ? 'bg-brand-soft' : 'bg-brand-dim'
        )}
      >
        {initials}
      </AvatarFallback>
    </Avatar>
  );
}

export function AccountSwitcher({
  compact = false,
  variant = 'default',
  onNavigate,
}: {
  compact?: boolean;
  variant?: 'default' | 'sidebar';
  onNavigate?: () => void;
}) {
  const { session, switchAccount, logout } = useAuth();
  const [accounts, setAccounts] = useState<SavedAccount[]>([]);
  const [active, setActive] = useState<string>();
  const [loaded, setLoaded] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const name = session?.name || session?.username || 'Saved accounts';
  const sidebar = variant === 'sidebar';

  async function loadAccounts() {
    try {
      const response = await accountFetch('/api/accounts', {
        cache: 'no-store',
        signal: AbortSignal.timeout(8_000),
      });
      if (!response.ok) throw new Error();
      const data = (await response.json()) as { accounts: SavedAccount[]; active: string };
      setAccounts(data.accounts);
      setActive(data.active);
      setLoaded(true);
    } catch {
      setError('Could not load saved accounts. Reopen this menu to try again.');
    }
  }

  async function run(action: () => Promise<void>) {
    setBusy(true);
    setError(undefined);
    try {
      await action();
    } catch (error) {
      setError(error instanceof Error ? error.message : 'Something went wrong. Please try again.');
    } finally {
      setBusy(false);
    }
  }

  async function forget(account: SavedAccount) {
    const response = await accountFetch('/api/accounts', {
      method: 'DELETE',
      signal: AbortSignal.timeout(8_000),
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: account.id }),
    });
    if (!response.ok) throw new Error('Could not remove this account. Please try again.');
    setAccounts((saved) => saved.filter(({ id }) => id !== account.id));
  }

  const otherAccounts = accounts.filter(({ id }) => id !== active);

  return (
    <div className={cn('min-w-0', compact && 'flex flex-col items-center')}>
      <DropdownMenu
        onOpenChange={(open) => {
          if (open) {
            setError(undefined);
            void loadAccounts();
          }
        }}
      >
        <DropdownMenuTrigger asChild>
          <button
            type="button"
            aria-label={session ? `Switch account. Current account: ${name}` : 'Saved accounts'}
            className={cn(
              'focus-visible:ring-ring flex items-center gap-2.5 text-left transition-colors outline-none focus-visible:ring-2',
              sidebar
                ? 'hover:bg-overlay-hover rounded-xl border'
                : 'hover:bg-sidebar-accent min-h-11 rounded-lg',
              compact
                ? cn('w-10 justify-center', sidebar && 'size-10 border-transparent p-0')
                : cn('w-full px-2', sidebar && 'border-sidebar-border bg-overlay p-2')
            )}
          >
            {session ? (
              <AccountAvatar name={name} sidebar={sidebar} />
            ) : (
              <ArrowLeftRight className="size-4 shrink-0" />
            )}
            {!compact && (
              <>
                <span className="min-w-0 flex-1">
                  <span
                    className={cn(
                      'block truncate font-medium',
                      sidebar ? 'text-sidebar-foreground text-xs' : 'text-foreground text-sm'
                    )}
                  >
                    {name}
                  </span>
                  {session && (
                    <span
                      className={cn(
                        'text-muted-foreground block truncate',
                        sidebar ? 'text-[10px]' : 'text-xs'
                      )}
                    >
                      {session.school}
                    </span>
                  )}
                </span>
                <ChevronDown className="text-muted-foreground size-4 shrink-0" aria-hidden="true" />
              </>
            )}
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent
          align="start"
          side={sidebar ? 'top' : 'bottom'}
          className={cn('w-72', sidebar && 'z-60')}
        >
          <DropdownMenuLabel>Accounts on this browser</DropdownMenuLabel>
          {!loaded && !error && (
            <p className="text-muted-foreground px-3 py-2 text-sm" role="status">
              Loading accounts…
            </p>
          )}
          {loaded && !accounts.length && (
            <p className="text-muted-foreground px-3 py-2 text-sm">No saved accounts</p>
          )}
          {accounts.map((account) => {
            const current = account.id === active;
            const label = account.name || (current && session?.name) || account.username;
            return (
              <DropdownMenuItem
                key={account.id}
                disabled={busy || current}
                onSelect={(event) => {
                  event.preventDefault();
                  void run(() => switchAccount(account));
                }}
                className="min-h-12 data-[disabled]:opacity-70"
              >
                <AccountAvatar name={label} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-medium">{label}</span>
                  <span className="text-muted-foreground block truncate text-xs">
                    {account.school} · {account.username}
                  </span>
                </span>
                {current && (
                  <Check className="text-brand-strong size-4" aria-label="Current account" />
                )}
              </DropdownMenuItem>
            );
          })}
          {error && (
            <p className="text-destructive px-3 py-2 text-sm" role="alert">
              {error}
            </p>
          )}
          {session && (
            <>
              <DropdownMenuSeparator />
              <DropdownMenuItem asChild disabled={busy || accounts.length >= MAX_SAVED_ACCOUNTS}>
                <Link href="/login?add=1" onNavigate={onNavigate}>
                  <UserPlus /> Add account
                </Link>
              </DropdownMenuItem>
              {accounts.length >= MAX_SAVED_ACCOUNTS && (
                <p className="text-muted-foreground px-3 py-1 text-xs">
                  Remove an account to add another.
                </p>
              )}
              <DropdownMenuItem asChild disabled={busy}>
                <Link href="/profile" onNavigate={onNavigate}>
                  <UserRound /> View profile
                </Link>
              </DropdownMenuItem>
            </>
          )}
          {otherAccounts.length > 0 && (
            <DropdownMenuSub>
              <DropdownMenuSubTrigger disabled={busy}>Remove saved account</DropdownMenuSubTrigger>
              <DropdownMenuPortal>
                <DropdownMenuSubContent className={sidebar ? 'z-70' : undefined}>
                  {otherAccounts.map((account) => (
                    <DropdownMenuItem
                      key={account.id}
                      onSelect={(event) => {
                        event.preventDefault();
                        void run(() => forget(account));
                      }}
                    >
                      <span className="truncate">{account.name || account.username}</span>
                    </DropdownMenuItem>
                  ))}
                </DropdownMenuSubContent>
              </DropdownMenuPortal>
            </DropdownMenuSub>
          )}
          {!session && accounts.some(({ id }) => id === active) && (
            <DropdownMenuItem
              disabled={busy}
              onSelect={(event) => {
                event.preventDefault();
                void run(logout);
              }}
            >
              <LogOut /> Forget current account
            </DropdownMenuItem>
          )}
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
}
