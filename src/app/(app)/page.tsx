import { AgentStatus } from "@/components/AgentStatus";
import { ExternalLink } from "@/components/ExternalLink";
import { IssueRow } from "@/components/IssueRow";
import { Season } from "@/components/Season";
import { Section } from "@/components/Section";
import { SubmitButton } from "@/components/SubmitButton";
import { getToday, profileWithSkills } from "@/lib/queries";
import { KIND_TEXT } from "../../../supabase/functions/_shared/email.ts";
import { markSeen } from "./actions";

export default async function TodayPage() {
  const profile = await profileWithSkills();
  if (!profile) return null;
  const { digest, replies, stopped, watchedAt, season, seasonNow } = await getToday(profile.time_zone);
  const { deadline } = digest;
  const fresh = { updated: watchedAt, timeZone: profile.time_zone };
  return (
    <div className="space-y-8">
      <div>
        <div className="flex flex-wrap items-start justify-between gap-x-8 gap-y-3">
          <div>
            <h1 className="text-2xl font-semibold">Today</h1>
            {deadline && <p className="text-lg">{deadline.name} {deadline.daysLeft === 0 ? "today" : `in ${deadline.daysLeft} ${deadline.daysLeft === 1 ? "day" : "days"}`}</p>}
          </div>
          <AgentStatus stopped={stopped} problems={digest.problems} />
        </div>
        {deadline && <Season dates={season} now={seasonNow} />}
      </div>

      <Section title="Waiting for you" {...fresh}>
        {replies.length === 0 ? <p className="text-muted">No replies are waiting.</p> : (
          <ul className="space-y-3">
            {replies.map((r) => (
              <li key={r.id} className="flex items-start justify-between gap-4">
                <div>
                  <ExternalLink href={r.url} className="font-medium">{r.title}</ExternalLink>
                  <p className="text-sm text-muted">{r.actor} replied in {r.repo}</p>
                </div>
                <form action={markSeen.bind(null, r.id)}><SubmitButton label={`Done with ${r.title}`}>Done</SubmitButton></form>
              </li>
            ))}
          </ul>
        )}
      </Section>

      <div className="grid gap-8 md:grid-cols-2">
        <Section title="Issues for you" {...fresh}>
          {digest.issues.length === 0 ? <p className="text-muted">No free newcomer issues yet. Follow a project to get suggestions.</p>
            : <ul className="space-y-4">{digest.issues.map((i) => <IssueRow key={i.url} issue={i} />)}</ul>}
        </Section>
        <Section title="Project updates" {...fresh}>
          {digest.updates.length === 0 ? <p className="text-muted">Nothing new in the last 7 days.</p> : (
            <ul className="space-y-4">
              {digest.updates.map((u, i) => (
                <li key={`${u.url}-${i}`}>
                  <ExternalLink href={u.url} className="font-medium">{u.title}</ExternalLink>
                  <p className="text-sm text-muted">{KIND_TEXT[u.kind] ?? u.kind}{u.actor ? ` by ${u.actor}` : ""} in {u.repo}</p>
                </li>
              ))}
            </ul>
          )}
        </Section>
      </div>

      <Section title="My contributions"><p className="text-muted">Coming in phase 2.</p></Section>
    </div>
  );
}
