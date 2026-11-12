"use client";

import { useActionState } from "react";
import { buttonClass, inputClass } from "@/components/ui";
import { signIn, type SignInState } from "./actions";

const initial: SignInState = { error: null };

export function LoginForm() {
  const [state, action, pending] = useActionState(signIn, initial);
  return (
    <form action={action} className="flex flex-col gap-4">
      <label className="flex flex-col gap-1.5 text-sm font-medium">
        Email
        <input
          name="email"
          type="email"
          autoComplete="username"
          required
          className={inputClass}
          aria-describedby={state.error ? "login-error" : undefined}
        />
      </label>
      <label className="flex flex-col gap-1.5 text-sm font-medium">
        Password
        <input
          name="password"
          type="password"
          autoComplete="current-password"
          required
          className={inputClass}
        />
      </label>
      {state.error ? (
        <p id="login-error" role="alert" className="rounded-control bg-bad-soft px-3 py-2 text-sm text-bad">
          {state.error}
        </p>
      ) : null}
      <button type="submit" disabled={pending} className={`${buttonClass.primary} mt-1 h-11`}>
        {pending ? "Signing in…" : "Sign in"}
      </button>
    </form>
  );
}
