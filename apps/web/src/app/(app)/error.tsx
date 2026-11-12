"use client";

import { buttonClass } from "@/components/ui";

export default function AppError({ reset }: { error: Error; reset: () => void }) {
  return (
    <div className="py-16">
      <h1 className="text-2xl font-semibold tracking-tight">This page could not be loaded</h1>
      <p className="mt-2 max-w-xl text-muted">
        Nothing was changed. Check your connection and try again. If it keeps happening, tell
        the person who looks after the system.
      </p>
      <button type="button" onClick={reset} className={`${buttonClass.primary} mt-6`}>
        Try again
      </button>
    </div>
  );
}
