"use client";

import { useActionState } from "react";
import { SubmitButton } from "@/components/SubmitButton";
import { addProject } from "../actions";

export function AddForm() {
  const [state, action] = useActionState(addProject, {});
  return (
    <form action={action}>
      <label htmlFor="repository" className="font-medium">Add a repository</label>
      <div className="mt-1 flex gap-2">
        <input key={state.value} id="repository" name="repository" required placeholder="owner/repo or a GitHub link" defaultValue={state.value} aria-describedby="add-error" className="field" autoCapitalize="none" spellCheck={false} />
        <SubmitButton main>Add</SubmitButton>
      </div>
      <p id="add-error" role="alert" className="text-sm text-stop">{state.error}</p>
    </form>
  );
}
