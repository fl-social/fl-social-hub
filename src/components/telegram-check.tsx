"use client";

import { useFormStatus } from "react-dom";
import { RefreshCw } from "lucide-react";

export function TelegramCheckButton({ label }: { label: string }) {
  const { pending } = useFormStatus();
  return (
    <button disabled={pending} className="btn-primary disabled:opacity-60">
      <RefreshCw className={`h-4 w-4 ${pending ? "animate-spin" : ""}`} /> {pending ? "Checking…" : label}
    </button>
  );
}
