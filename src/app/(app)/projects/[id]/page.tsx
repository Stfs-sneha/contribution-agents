import type { Metadata } from "next";
import Link from "next/link";
import { AiLabel } from "@/components/AiLabel";
import { ExternalLink } from "@/components/ExternalLink";
import { HealthScore } from "@/components/HealthScore";
import { Section } from "@/components/Section";
import { SubmitButton } from "@/components/SubmitButton";
import { getProject, profileWithSkills } from "@/lib/queries";
import { KIND_TEXT } from "../../../../../supabase/functions/_shared/email.ts";
import { LABEL_TEXT } from "../../../../../supabase/functions/_shared/policy-rules.ts";
import { checkRules, removeCorrection, setFollowed } from "../../actions";
import { CorrectionForm } from "./correction-form";

export const metadata: Metadata = { title: "Project" };

const SIGNALS: Record<string, string> = { merged: "Merged work", reply: "Reply time", newcomers: "First-timers", issues: "New issues", activity: "Activity", summary: "Result" };

export default async function ProjectPage({ params }: { params: Promise<{ id: string }> }) {
  const profile = await profileWithSkills();
  if (!profile) return null;
  const { id } = await params;
  const found = /^\d{1,15}$/.test(id) ? await getProject(Number(id), profile.skills) : null;
  if (!found) {
    return <div className="space-y-3"><h1 className="text-2xl font-semibold">Project not found</h1><p>This project is not on your list. <Link href="/projects">See all projects</Link></p></div>;
  }
  const { project, maintainers, events, issues, checking } = found;
  const { health_scores: health, ai_policies: policy, organizations: org } = project;
  const watched = { updated: project.last_checked_at, timeZone: profile.time_zone };
  const day = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", timeZone: profile.time_zone });
  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <h1 className="text-2xl font-semibold">{project.full_name}</h1>
          <p className="text-muted">{[org?.name, project.languages.join(", ")].filter(Boolean).join(" · ")}</p>
          {project.gsoc.text && <p className={project.gsoc.is2027 ? "font-medium text-accent" : "text-muted"}>{project.gsoc.text}</p>}
          {project.status !== "ok" && <p className="font-medium text-stop">{project.status === "archived" ? "This project is archived and accepts no changes" : "This project is no longer available on GitHub"}</p>}
          <p className="mt-1 flex flex-wrap gap-x-4">
            <ExternalLink href={`https://github.com/${project.full_name}`}>Open on GitHub</ExternalLink>
            {org?.next_ideas_url && !org.years.includes(2027) && <ExternalLink href={org.next_ideas_url}>GSoC 2027 ideas</ExternalLink>}
            {org?.ideas_url && <ExternalLink href={org.ideas_url}>{`GSoC ${org.years.length ? Math.max(...org.years) : ""} ideas`}</ExternalLink>}
            {org?.guidance_url && <ExternalLink href={org.guidance_url}>GSoC guidance</ExternalLink>}
          </p>
        </div>
        <form action={setFollowed.bind(null, project.id, !project.followed)}><SubmitButton main={!project.followed}>{project.followed ? "Unfollow" : "Follow"}</SubmitButton></form>
      </div>

      <Section title="AI rules" updated={policy?.checked_at ?? null} timeZone={profile.time_zone}>
        <p><AiLabel label={project.label} /></p>
        {policy?.override_label ? (
          <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-2">
            <p>Set by you. {policy.override_url && <ExternalLink href={policy.override_url}>See your source</ExternalLink>}</p>
            <form action={removeCorrection.bind(null, project.id)}><SubmitButton>Remove correction</SubmitButton></form>
          </div>
        ) : null}
        {policy?.override_label && policy.override_label !== policy.label && <p className="mt-2 text-muted">The page itself says: {LABEL_TEXT[policy.label]}</p>}
        {policy?.quote && (
          <blockquote className="mt-2 border-l-2 border-line pl-4">
            “{policy.quote}”
            {policy.source_url && <p className="text-sm"><ExternalLink href={policy.source_url}>Read the source</ExternalLink></p>}
          </blockquote>
        )}
        <div className="mt-3">
          {checking ? <p role="status" className="text-muted">Checking. The result appears here in a few minutes.</p>
            : <form action={checkRules.bind(null, project.id)}><SubmitButton>Check rules</SubmitButton></form>}
        </div>
        <CorrectionForm repositoryId={project.id} label={policy?.override_label ?? policy?.label ?? "unclear"} url={policy?.override_url ?? ""} />
      </Section>

      <Section title="Health" updated={health?.checked_at ?? null} timeZone={profile.time_zone}>
        <p className="mb-2 text-lg"><HealthScore score={health?.score ?? null} checked={health !== null} /></p>
        {health && (
          <ul className="divide-y divide-line">
            {health.reasons.map((r) => (
              <li key={r.signal} className="flex justify-between gap-4 py-2">
                <span><span className="font-medium">{SIGNALS[r.signal] ?? r.signal}</span><br /><span className="text-sm text-muted">{r.text}</span></span>
                {r.max > 0 && <span className="shrink-0 text-sm tabular-nums">{r.points === null ? "Not measured" : `${Math.round(r.points)} of ${r.max}`}</span>}
              </li>
            ))}
          </ul>
        )}
      </Section>

      <Section title="Newcomer issues" {...watched}>
        {issues.length === 0 ? <p className="text-muted">No free newcomer issues right now.</p> : (
          <ul className="space-y-3">
            {issues.map((i) => <li key={i.number}><ExternalLink href={i.url} className="font-medium">{i.title}</ExternalLink><p className="text-sm text-muted">#{i.number}, changed {day.format(new Date(i.updated_at))}. {i.labels.join(", ")}</p></li>)}
          </ul>
        )}
      </Section>

      <div className="grid gap-8 md:grid-cols-2">
        <Section title="Maintainers" {...watched}>
          {maintainers.length === 0 ? <p className="text-muted">None found yet.</p> : (
            <ul className="space-y-1">
              {maintainers.map((m) => <li key={m.login} className="flex justify-between gap-4"><ExternalLink href={`https://github.com/${m.login}`}>{m.login}</ExternalLink></li>)}
            </ul>
          )}
        </Section>
        <Section title="Activity" {...watched}>
          {events.length === 0 ? <p className="text-muted">Nothing yet.</p> : (
            <ul className="space-y-3">
              {events.map((e) => <li key={e.id}><ExternalLink href={e.url} className="font-medium">{e.title}</ExternalLink><p className="text-sm text-muted">{KIND_TEXT[e.kind] ?? e.kind}{e.actor ? ` by ${e.actor}` : ""}, {day.format(new Date(e.occurred_at))}</p></li>)}
            </ul>
          )}
        </Section>
      </div>
    </div>
  );
}
