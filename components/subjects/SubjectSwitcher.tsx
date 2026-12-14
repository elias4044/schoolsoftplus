'use client';

import { ChevronsUpDown } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { triggerCommandPalette } from '@/components/command-palette';

export function SubjectSwitcher() {
  return (
    <Button
      variant="outline"
      aria-haspopup="dialog"
      className="bg-card h-11 gap-2 rounded-lg px-3 text-sm"
      onClick={() => triggerCommandPalette('subjects')}
    >
      <ChevronsUpDown />
      Switch subject
    </Button>
  );
}
