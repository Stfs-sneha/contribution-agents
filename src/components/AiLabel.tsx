import { LABEL_TEXT, type PolicyLabel } from "../../supabase/functions/_shared/policy-rules.ts";

const TONE: Record<PolicyLabel, string> = {
  allowed: "text-ok", disclose: "text-warn", no_ai_content: "text-stop", no_ai_at_all: "text-stop", unclear: "text-muted",
};

/** A project's AI rule. When it is not known, it always says how to stay safe. */
export function AiLabel({ label }: { label: PolicyLabel | null }) {
  const unknown = label === null || label === "unclear";
  return (
    <span>
      <span className={`font-medium ${TONE[label ?? "unclear"]}`}>{label === null ? "Not checked" : LABEL_TEXT[label]}</span>
      {unknown && <span className="text-muted">. Treat as no AI content until you ask the maintainers</span>}
    </span>
  );
}
