"use client";

import { useActionState } from "react";
import { SubmitButton } from "@/components/SubmitButton";
import { LABEL_TEXT } from "../../../../../supabase/functions/_shared/policy-rules.ts";
import { saveCorrection } from "../../actions";

export function CorrectionForm({ repositoryId, label, url }: { repositoryId: number; label: string; url: string }) {
  const [state, action] = useActionState(saveCorrection.bind(null, repositoryId), {});
  const values = state.values ?? { label, url };
  return (
    <details className="mt-3">
      <summary className="min-h-11 cursor-pointer py-2 text-accent">Correct this</summary>
      <form action={action} key={JSON.stringify(values)} className="max-w-md space-y-3">
        <div>
          <label htmlFor="label" className="font-medium">Correct rule</label>
          <select id="label" name="label" defaultValue={values.label} className="field mt-1">{Object.entries(LABEL_TEXT).map(([value, name]) => <option key={value} value={value}>{name}</option>)}</select>
        </div>
        <div>
          <label htmlFor="url" className="font-medium">Link that proves it</label>
          <input id="url" name="url" type="url" required defaultValue={values.url} aria-describedby="correction-error" className="field mt-1" />
        </div>
        <p id="correction-error" role="alert" className="text-sm text-stop">{state.error}</p>
        <SubmitButton main>Save correction</SubmitButton>
      </form>
    </details>
  );
}
