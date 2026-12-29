"use client";

import { useFormStatus } from "react-dom";

export function SubmitButton({ main, label, children }: { main?: boolean; label?: string; children: React.ReactNode }) {
  const { pending } = useFormStatus();
  return <button type="submit" disabled={pending} aria-label={label} className={`button ${main ? "button-main" : ""}`}>{children}</button>;
}
