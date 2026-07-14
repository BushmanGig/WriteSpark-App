"use client";

import { useActionState, useState } from "react";
import { requestPasswordReset, signIn, signUp, type AuthState } from "./actions";

const initial: AuthState = { error: null, notice: null };

export function AuthForm() {
  const [tab, setTab] = useState<"in" | "up" | "reset">("in");
  const action = tab === "in" ? signIn : tab === "up" ? signUp : requestPasswordReset;
  const [state, formAction, pending] = useActionState(action, initial);

  return (
    <div className="p-4">
      <div className="mb-3 flex gap-1.5">
        {(
          [
            ["in", "Sign in"],
            ["up", "Create account"],
            ["reset", "Reset password"],
          ] as const
        ).map(([key, label]) => (
          <button
            key={key}
            onClick={() => setTab(key)}
            className={`rounded border px-2 py-1 text-[11px] ${
              tab === key ? "border-accent bg-accent/15 text-ink" : "border-line text-dim hover:text-ink"
            }`}
          >
            {label}
          </button>
        ))}
      </div>
      <form action={formAction} className="space-y-2.5">
        <label className="block text-[11px] text-dim">
          Email
          <input
            name="email"
            type="email"
            required
            autoComplete="email"
            className="mt-1 w-full rounded border border-line bg-surface2 px-2.5 py-1.5 text-[13px] text-ink outline-none focus:border-accent"
          />
        </label>
        {tab !== "reset" && (
          <label className="block text-[11px] text-dim">
            Password {tab === "up" && <span>(min 8 characters)</span>}
            <input
              name="password"
              type="password"
              required
              minLength={8}
              autoComplete={tab === "up" ? "new-password" : "current-password"}
              className="mt-1 w-full rounded border border-line bg-surface2 px-2.5 py-1.5 text-[13px] text-ink outline-none focus:border-accent"
            />
          </label>
        )}
        {state.error && <p className="text-[11px] text-danger">{state.error}</p>}
        {state.notice && <p className="text-[11px] text-signal">{state.notice}</p>}
        <button
          type="submit"
          disabled={pending}
          className="w-full rounded border border-accent/60 bg-accent/20 px-3 py-1.5 text-[12px] font-semibold text-ink disabled:opacity-50"
        >
          {pending ? "Working…" : tab === "in" ? "Sign in" : tab === "up" ? "Create account" : "Send reset link"}
        </button>
      </form>
    </div>
  );
}
