"use client";

import { useState } from "react";
import { Doodle } from "./doodles";

export function CopyButton({ text, label = "Copy caption" }: { text: string; label?: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      className="btn-ghost"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(text);
          setCopied(true);
          setTimeout(() => setCopied(false), 1500);
        } catch {
          /* clipboard blocked: user can select the text manually */
        }
      }}
    >
      {copied ? <>Copied <Doodle name="tick" size={14} tone="none" /></> : label}
    </button>
  );
}
