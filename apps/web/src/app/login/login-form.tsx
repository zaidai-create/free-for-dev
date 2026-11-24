"use client";

import { Eye, EyeOff } from "lucide-react";
import { useActionState, useState } from "react";
import { buttonClass, inputClass } from "@/components/ui";
import { signIn, type SignInState } from "./actions";

const initial: SignInState = { error: null };

export function LoginForm() {
  const [state, action, pending] = useActionState(signIn, initial);
  const [show, setShow] = useState(false);
  const [caps, setCaps] = useState(false);
  const capsCheck = (e: React.KeyboardEvent<HTMLInputElement>) => setCaps(e.getModifierState("CapsLock"));

  return (
    <form action={action} className="flex flex-col gap-4">
      <label className="flex flex-col gap-1.5 text-sm font-medium">
        Email
        <input
          name="email"
          type="email"
          autoComplete="username"
          required
          autoFocus
          className={inputClass}
          aria-describedby={state.error ? "login-error" : undefined}
        />
      </label>
      <label className="flex flex-col gap-1.5 text-sm font-medium">
        Password
        <span className="relative">
          <input
            name="password"
            type={show ? "text" : "password"}
            autoComplete="current-password"
            required
            onKeyUp={capsCheck}
            onKeyDown={capsCheck}
            className={`${inputClass} pr-12`}
          />
          <button
            type="button"
            onClick={() => setShow((v) => !v)}
            className="absolute inset-y-0 right-0 grid w-11 place-items-center text-muted hover:text-ink"
            aria-label={show ? "Hide password" : "Show password"}
            aria-pressed={show}
          >
            {show ? <EyeOff size={18} aria-hidden /> : <Eye size={18} aria-hidden />}
          </button>
        </span>
      </label>
      {caps ? <p className="-mt-2 text-[13px] text-warn">Caps Lock is on.</p> : null}
      {state.error ? (
        <p id="login-error" role="alert" className="rounded-control bg-bad-soft px-3 py-2 text-sm text-bad">
          {state.error}
        </p>
      ) : null}
      <button type="submit" disabled={pending} className={`${buttonClass.primary} mt-1 h-12`}>
        {pending ? "Signing in…" : "Sign in"}
      </button>
    </form>
  );
}
