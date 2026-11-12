import type { Metadata } from "next";
import { LoginForm } from "./login-form";

export const metadata: Metadata = { title: "Sign in" };

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ reason?: string }>;
}) {
  const { reason } = await searchParams;
  return (
    <main className="grid min-h-dvh place-items-center px-4 py-10">
      <div className="w-full max-w-sm">
        <div className="mb-8 flex items-center gap-2.5">
          <span className="grid size-8 place-items-center rounded-md bg-accent font-mono text-sm font-semibold text-accent-ink">
            F
          </span>
          <span className="text-lg font-semibold tracking-tight">Finance Operations</span>
        </div>
        <h1 className="text-2xl font-semibold tracking-tight">Sign in</h1>
        <p className="ledger-rule mt-1 mb-6 pb-5 text-muted">
          Accounts are created by a firm partner. There is no public sign-up.
        </p>
        {reason === "inactive" ? (
          <p role="alert" className="mb-4 rounded-control bg-warn-soft px-3 py-2 text-sm text-warn">
            This account is not active. Ask a partner to restore it.
          </p>
        ) : null}
        <LoginForm />
      </div>
    </main>
  );
}
