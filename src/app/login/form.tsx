"use client";

import { useActionState } from "react";
import { signIn } from "./actions";



export function SignInForm() {
  const [state, action, pending] = useActionState(signIn, {});
  return (
    <form action={action} className="space-y-4">
      <div>
        <label htmlFor="email">Email</label>
        <input id="email" name="email" type="email" autoComplete="username" required defaultValue={state.email} className="field mt-1" />
      </div>
      <div>
        <label htmlFor="password">Password</label>
        <input id="password" name="password" type="password" autoComplete="current-password" required className="field mt-1" />
      </div>
      <p role="alert" className="text-stop">{state.error}</p>
      <button type="submit" disabled={pending} className="button button-main w-full">
        Sign in
      </button>
    </form>
  );
}
