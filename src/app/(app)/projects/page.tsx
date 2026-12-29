import type { Metadata } from "next";
import Link from "next/link";
import { AiLabel } from "@/components/AiLabel";
import { HealthScore } from "@/components/HealthScore";
import { UpdatedAt } from "@/components/Section";
import { SubmitButton } from "@/components/SubmitButton";
import { getProjects, profileWithSkills, type Filters } from "@/lib/queries";
import { LABEL_TEXT, type PolicyLabel } from "../../../../supabase/functions/_shared/policy-rules.ts";
import { setFollowed } from "../actions";
import { AddForm } from "./add-form";

export const metadata: Metadata = { title: "Projects" };

const MATCHES = [[0, "Any"], [34, "Some skills"], [67, "Most skills"], [100, "Best match"]] as const;

function readFilters(params: Record<string, string | string[] | undefined>): Filters {
  const match = Number(params.match);
  const ai = String(params.ai ?? "");
  return { match: match > 0 ? match : 0, ai: ai in LABEL_TEXT ? (ai as PolicyLabel) : "", gsoc2027: params.gsoc === "2027", followed: params.followed === "on" };
}

export default async function ProjectsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const profile = await profileWithSkills();
  if (!profile) return null;
  const filters = readFilters(await searchParams);
  const { projects, total, updatedAt } = await getProjects(profile.skills, filters);
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4">
        <h1 className="text-2xl font-semibold">Projects</h1>
        <UpdatedAt at={updatedAt} timeZone={profile.time_zone} />
      </div>
      <div className="grid gap-6 md:grid-cols-2">
        <AddForm />
        <form className="grid grid-cols-2 items-end gap-3" key={JSON.stringify(filters)}>
          <div>
            <label htmlFor="match" className="font-medium">Skill match</label>
            <select id="match" name="match" defaultValue={filters.match} className="field mt-1">{MATCHES.map(([value, name]) => <option key={value} value={value}>{name}</option>)}</select>
          </div>
          <div>
            <label htmlFor="ai" className="font-medium">AI rules</label>
            <select id="ai" name="ai" defaultValue={filters.ai} className="field mt-1">
              <option value="">Any</option>
              {Object.entries(LABEL_TEXT).map(([value, name]) => <option key={value} value={value}>{name}</option>)}
            </select>
          </div>
          <div>
            <label htmlFor="gsoc" className="font-medium">GSoC</label>
            <select id="gsoc" name="gsoc" defaultValue={filters.gsoc2027 ? "2027" : ""} className="field mt-1"><option value="">Any</option><option value="2027">GSoC 2027</option></select>
          </div>
          <label className="flex min-h-11 items-center gap-2"><input type="checkbox" name="followed" defaultChecked={filters.followed} className="size-5 accent-accent" /> Followed only</label>
          <button type="submit" className="button col-span-2">Filter</button>
        </form>
      </div>
      {projects.length === 0 ? (
        <p className="text-muted">{total === 0 ? "Scout has not found projects yet. It runs every morning, and soon after you change your skills. You can add one yourself above." : "No projects match these filters."}</p>
      ) : (
        <ul aria-label="Projects" className="divide-y divide-line border-y border-line">
          {projects.map((p) => (
            <li key={p.id} className="flex items-start justify-between gap-4 py-4">
              <div>
                <Link href={`/projects/${p.id}`} className="font-medium">{p.full_name}</Link>
                <p className="text-sm text-muted">{[p.organizations?.name, p.languages.slice(0, 3).join(", "), p.status === "ok" ? "" : p.status === "archived" ? "Archived" : "No longer on GitHub"].filter(Boolean).join(" · ")}</p>
                <p className="text-sm"><span className="mr-3">Match <strong className="tabular-nums">{p.match}</strong></span><HealthScore score={p.health_scores?.score ?? null} checked={p.health_scores !== null} /></p>
                {p.gsoc.text && <p className={`text-sm ${p.gsoc.is2027 ? "font-medium text-accent" : "text-muted"}`}>{p.gsoc.text}</p>}
                <p className="text-sm"><AiLabel label={p.label} /></p>
              </div>
              <form action={setFollowed.bind(null, p.id, !p.followed)}>
                <SubmitButton label={`${p.followed ? "Unfollow" : "Follow"} ${p.full_name}`}>{p.followed ? "Unfollow" : "Follow"}</SubmitButton>
              </form>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
