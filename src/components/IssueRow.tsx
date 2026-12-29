import type { SuggestedIssue } from "../../supabase/functions/_shared/digest.ts";
import { AiLabel } from "./AiLabel";
import { ExternalLink } from "./ExternalLink";
import { HealthScore } from "./HealthScore";

export function IssueRow({ issue }: { issue: SuggestedIssue }) {
  return (
    <li>
      <ExternalLink href={issue.url} className="font-medium">{issue.title}</ExternalLink>
      <p className="text-sm text-muted">{issue.repo}</p>
      <p className="text-sm"><HealthScore score={issue.health} /></p>
      <p className="text-sm"><AiLabel label={issue.label} /></p>
    </li>
  );
}
