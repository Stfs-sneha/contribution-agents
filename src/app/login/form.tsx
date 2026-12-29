"use client";

import { useActionState } from "react";
import { signIn } from "./actions";

const field = "mt-1 w-full rounded-md border border-neutral-400 bg-transparent px-3 py-2";

export function SignInForm() {
  const [state, action, pending] = useActionState(signIn, {});
  return (
    <form action={action} className="space-y-4">
      <div>
        <label htmlFor="email">Email</label>
        <input id="email" name="email" type="email" autoComplete="username" required defaultValue={state.email} className={field} />
      </div>
      <div>
        <label htmlFor="password">Password</label>
        <input id="password" name="password" type="password" autoComplete="current-password" required className={field} />
      </div>
      <p role="alert" className="text-red-700 dark:text-red-400">{state.error}</p>
      <button type="submit" disabled={pending} className="w-full rounded-md bg-foreground px-4 py-2 text-background disabled:opacity-60">
        Sign in
      </button>
    </form>
  );
}
