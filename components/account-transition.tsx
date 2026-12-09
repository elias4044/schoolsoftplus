'use client';

import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { ArrowLeftRight } from 'lucide-react';

export function AccountTransition({
  label,
  covering,
}: {
  label: string | null;
  covering: boolean;
}) {
  const reducedMotion = useReducedMotion();
  return (
    <AnimatePresence>
      {covering && label !== null && (
        <motion.div
          className="bg-background fixed inset-0 z-[10000] grid place-items-center"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: reducedMotion ? 0 : 0.18 }}
        >
          <motion.div
            className="flex items-center gap-3 px-5 text-sm font-medium"
            initial={reducedMotion ? false : { opacity: 0, y: 8, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            transition={{ duration: reducedMotion ? 0 : 0.24 }}
            role="status"
          >
            <span className="bg-brand-dim text-brand-strong grid size-11 shrink-0 place-items-center rounded-full">
              <ArrowLeftRight className="size-5" aria-hidden="true" />
            </span>
            <span className="min-w-0">
              <span className="text-muted-foreground block text-xs">Switching account</span>
              <span className="block max-w-[65vw] truncate">{label}</span>
            </span>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
