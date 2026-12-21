'use client';

import { createContext, useContext, useState, type ReactNode } from 'react';

import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';

type Question = { message: string; initial?: string; resolve: (answer: string | null) => void };
const Ask = createContext<(message: string, initial?: string) => Promise<string | null>>(
  async () => null
);
export const useSpaceDialog = () => useContext(Ask);
export function SpaceDialogs({ children }: { children: ReactNode }) {
  const [question, set] = useState<Question>();
  const rename = question?.initial !== undefined;
  function finish(answer: string | null) {
    question?.resolve(answer);
    set(undefined);
  }
  return (
    <Ask.Provider
      value={(message, initial) => new Promise((resolve) => set({ message, initial, resolve }))}
    >
      {children}
      <Dialog
        open={!!question}
        onOpenChange={(v) => {
          if (!v) finish(null);
        }}
      >
        <DialogContent>
          <DialogTitle>{rename ? 'Rename file' : 'Confirm action'}</DialogTitle>
          <DialogDescription>{question?.message}</DialogDescription>
          <form
            className="grid gap-4"
            onSubmit={(e) => {
              e.preventDefault();
              const result = rename
                ? String(new FormData(e.currentTarget).get('name') ?? '').trim()
                : 'yes';
              if (result) finish(result);
            }}
          >
            {rename && (
              <Input
                aria-label="File name"
                name="name"
                defaultValue={question?.initial}
                autoFocus
              />
            )}
            <DialogFooter>
              <Button
                variant="secondary"
                type="button"
                autoFocus={!rename}
                onClick={() => finish(null)}
              >
                Cancel
              </Button>
              <Button type="submit" variant={rename ? 'default' : 'destructive'}>
                {rename ? 'Rename' : 'Confirm'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </Ask.Provider>
  );
}
