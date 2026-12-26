"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { ArrowRight } from "lucide-react";
import { INPUT_CLASS, LABEL_CLASS, PRIMARY_BUTTON } from "@/lib/admin-constants";

export default function CodeEntryForm() {
  const router = useRouter();
  const [code, setCode] = useState("");
  const [error, setError] = useState("");

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    const trimmed = code.trim();
    if (!trimmed) {
      setError("Enter your 7-digit broadcast code.");
      return;
    }
    if (!/^\d{7}$/.test(trimmed)) {
      setError("The broadcast code must be exactly 7 digits.");
      return;
    }
    setError("");
    router.push(`/${trimmed}`);
  };

  return (
    <form onSubmit={handleSubmit} className="mt-7 space-y-3" noValidate>
      <label className={LABEL_CLASS} htmlFor="broadcast-code">
        Broadcast Code
      </label>
      <div className="flex flex-col gap-2.5 sm:flex-row">
        <input
          id="broadcast-code"
          type="text"
          inputMode="numeric"
          autoComplete="off"
          maxLength={7}
          value={code}
          onChange={(e) => {
            const digits = e.target.value.replace(/\D/g, "").slice(0, 7);
            setCode(digits);
            if (error) setError("");
          }}
          placeholder="e.g. 3486373"
          aria-invalid={Boolean(error)}
          aria-describedby={error ? "code-error" : undefined}
          className={INPUT_CLASS + " flex-1 font-mono text-base tracking-[0.28em]"}
        />
        <button type="submit" className={PRIMARY_BUTTON + " shrink-0 px-6"}>
          Listen <ArrowRight className="h-4 w-4" />
        </button>
      </div>
      {error && (
        <p id="code-error" role="alert" className="text-xs text-red-400">
          {error}
        </p>
      )}
    </form>
  );
}
