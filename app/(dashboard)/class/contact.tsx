import { useState } from 'react';
import { Briefcase, ChevronRight, Copy, Mail, MapPin, Phone } from 'lucide-react';

import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';

import type { Person } from './directory';

function Initials({ name, large = false }: { name: string; large?: boolean }) {
  const words = name.trim().split(/\s+/);
  const initials = (words[0][0] ?? '') + (words.length > 1 ? words[words.length - 1][0] : '');
  let hash = 0;
  for (const c of name) hash = (hash * 31 + c.charCodeAt(0)) | 0;
  return (
    <span
      aria-hidden
      className={cn(
        'inline-grid shrink-0 place-items-center rounded-full font-semibold uppercase',
        large ? 'size-14 text-lg' : 'size-10 text-sm'
      )}
      style={{
        backgroundColor: `oklch(90% .064 ${Math.abs(hash) % 360})`,
        color: `oklch(32% .085 ${Math.abs(hash) % 360})`,
      }}
    >
      {initials || '?'}
    </span>
  );
}

function Details({ person, section }: { person: Person; section: string }) {
  const [status, setStatus] = useState('');
  const fields = [
    { label: 'Email', value: person.email, scheme: 'mailto:', Icon: Mail },
    ...('roles' in person
      ? [
          { label: 'Work phone', value: person.workphone, scheme: 'tel:', Icon: Phone },
          { label: 'Contact information', value: person.contactInfo, scheme: '', Icon: Briefcase },
        ]
      : [{ label: 'Address', value: person.address, scheme: '', Icon: MapPin }]),
  ];
  async function copy(value: string, label: string) {
    try {
      await navigator.clipboard.writeText(value);
      setStatus(label + ' copied.');
    } catch {
      setStatus('Copy failed. Select the text to copy it manually.');
    }
  }
  return (
    <>
      <DialogHeader>
        <Initials name={person.name} large />
        <DialogTitle className="mt-2 text-xl wrap-anywhere">{person.name}</DialogTitle>
        <DialogDescription className="wrap-anywhere">{section || 'Student'}</DialogDescription>
      </DialogHeader>
      {'roles' in person && person.roles.length > 0 && (
        <div>
          <h3 className="text-muted-foreground mb-1 text-xs font-medium">Roles</h3>
          <ul className="flex flex-wrap gap-1.5">
            {person.roles.map((role, i) => (
              <li className="bg-muted rounded-md px-2 py-1 text-sm wrap-anywhere" key={i}>
                {role}
              </li>
            ))}
          </ul>
        </div>
      )}
      <dl className="divide-border divide-y">
        {fields.map(
          ({ label, value, Icon, scheme }) =>
            value && (
              <div key={label} className="py-2">
                <dt className="text-muted-foreground flex items-center gap-2 text-xs font-medium">
                  <Icon aria-hidden className="size-4" />
                  {label}
                </dt>
                <dd className="flex items-center justify-between gap-2 text-sm wrap-anywhere whitespace-pre-line">
                  {scheme ? (
                    <a
                      className="focus-visible:outline-brand-strong flex min-h-11 min-w-0 items-center rounded-md underline underline-offset-4"
                      href={scheme + value}
                    >
                      {value}
                    </a>
                  ) : (
                    <span className="min-w-0 select-text">{value}</span>
                  )}
                  <Button
                    variant="ghost"
                    size="icon"
                    className="size-11"
                    aria-label={'Copy ' + label.toLowerCase()}
                    onClick={() => copy(value, label)}
                  >
                    <Copy />
                  </Button>
                </dd>
              </div>
            )
        )}
      </dl>
      {!fields.some((f) => f.value) && (
        <p className="text-muted-foreground text-sm">No contact details available.</p>
      )}
      <p role="status" className="text-sm empty:sr-only">
        {status}
      </p>
    </>
  );
}

export function Contact({
  person,
  section,
  compact,
}: {
  person: Person;
  section: string;
  compact: boolean;
}) {
  const staff = 'roles' in person;
  const summary = staff ? person.roles.join(' · ') || section : person.email || 'Student';
  return (
    <li
      className={cn(
        'group flex min-w-0 items-center gap-1 px-2',
        compact ? 'py-1' : 'card-base hover:border-brand/40 py-2 motion-safe:transition-colors'
      )}
    >
      <Dialog>
        <DialogTrigger asChild>
          <button className="hover:bg-overlay-hover focus-visible:outline-brand-strong flex min-w-0 flex-1 items-center gap-3 rounded-lg p-2 text-left focus-visible:outline-2">
            <Initials name={person.name} />
            <span className="min-w-0 flex-1">
              <span
                className={cn(
                  'text-[.9375rem] font-semibold wrap-anywhere',
                  compact ? 'block truncate' : 'line-clamp-2'
                )}
              >
                {person.name}
              </span>
              <span className="text-muted-foreground block truncate text-sm">{summary}</span>
            </span>
            {compact && staff && person.email && (
              <span className="text-muted-foreground hidden w-1/3 truncate text-sm @3xl:block">
                {person.email}
              </span>
            )}
            <span className="sr-only">Open contact details</span>
            <ChevronRight
              className="text-muted-foreground size-4 shrink-0 motion-safe:transition-transform motion-safe:group-hover:translate-x-0.5"
              aria-hidden
            />
          </button>
        </DialogTrigger>
        <DialogContent className="motion-reduce:animate-none!">
          <Details person={person} section={section} />
        </DialogContent>
      </Dialog>
      {person.email && (
        <Button asChild size="icon" variant="ghost" className="size-11">
          <a href={'mailto:' + person.email} aria-label={'Email ' + person.name}>
            <Mail />
          </a>
        </Button>
      )}
      {compact && staff && person.workphone && (
        <Button asChild size="icon" variant="ghost" className="hidden size-11 @sm:inline-flex">
          <a href={'tel:' + person.workphone} aria-label={'Call ' + person.name}>
            <Phone />
          </a>
        </Button>
      )}
    </li>
  );
}
