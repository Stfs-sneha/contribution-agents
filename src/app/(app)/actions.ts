"use server";

import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { checkAccess } from "@/lib/auth";
import { createServerSupabase } from "@/lib/supabase/server";
import { parseGitHubUrl } from "../../../supabase/functions/_shared/github.ts";

const id = z.coerce.number().int().positive();

/** Every action checks again who is asking. The database checks too. */
async function ownerDatabase() {
  const { isOwner } = await checkAccess();
  if (!isOwner) throw new Error("This account has no access");
  return createServerSupabase();
}
function must({ error }: { error: { message: string } | null }) {
  if (error) throw new Error(`Could not save: ${error.message}`);
}
type Database = Awaited<ReturnType<typeof ownerDatabase>>;

async function requestChecks(db: Database, repository_id: number) {
  for (const kind of ["check_policy", "score_repo", "watch_repo"]) must(await db.rpc("request_job", { kind, repository_id }));
}

export type AddState = { error?: string; value?: string };

export async function addProject(_previous: AddState, form: FormData): Promise<AddState> {
  const value = String(form.get("repository") ?? "").trim().slice(0, 300);
  const target = parseGitHubUrl(value);
  if (!target) return { error: "Only GitHub repositories work for now", value };
  if (!target.repo) return { error: "Add the repository name too, like owner/repo", value };
  const full_name = `${target.owner}/${target.repo}`.toLowerCase();
  const db = await ownerDatabase();
  const added = await db.from("repositories").insert({ full_name, origin: "manual", followed: true });
  // 23505: Scout already found it, so just follow it.
  if (added.error?.code === "23505") must(await db.from("repositories").update({ followed: true }).eq("full_name", full_name));
  else must(added);
  const { data, error } = await db.from("repositories").select("id").eq("full_name", full_name).single();
  if (error) throw new Error("Could not open the new project");
  await requestChecks(db, data.id);
  redirect(`/projects/${data.id}`);
}

export async function setFollowed(repositoryId: number, followed: boolean): Promise<void> {
  const db = await ownerDatabase();
  must(await db.from("repositories").update({ followed: followed === true }).eq("id", id.parse(repositoryId)));
  if (followed === true) await requestChecks(db, repositoryId);
  refresh();
}

export async function checkRules(repositoryId: number): Promise<void> {
  const db = await ownerDatabase();
  must(await db.rpc("request_job", { kind: "check_policy", repository_id: id.parse(repositoryId) }));
  refresh();
}

export async function markSeen(replyId: number): Promise<void> {
  const db = await ownerDatabase();
  must(await db.from("replies").update({ seen: true }).eq("id", id.parse(replyId)));
  refresh();
}

export type CorrectionState = { error?: string; values?: { label: string; url: string } };
const correction = z.object({
  label: z.enum(["allowed", "disclose", "no_ai_content", "no_ai_at_all", "unclear"]),
  url: z.string().max(500).regex(/^https:\/\/\S+$/),
});

export async function saveCorrection(repositoryId: number, _previous: CorrectionState, form: FormData): Promise<CorrectionState> {
  const values = { label: String(form.get("label") ?? ""), url: String(form.get("url") ?? "").trim() };
  const parsed = correction.safeParse(values);
  if (!parsed.success) return { error: "Add a link that starts with https://", values };
  const db = await ownerDatabase();
  // Nothing to correct yet? The row appears after the first check.
  const saved = await db.from("ai_policies").update({ override_label: parsed.data.label, override_url: parsed.data.url }).eq("repository_id", id.parse(repositoryId)).select("id");
  must(saved);
  if (!saved.data?.length) return { error: "Wait for the first check to finish, then try again", values };
  refresh();
  return {};
}

export async function removeCorrection(repositoryId: number): Promise<void> {
  const db = await ownerDatabase();
  must(await db.from("ai_policies").update({ override_label: null, override_url: null }).eq("repository_id", id.parse(repositoryId)));
  refresh();
}

const FIELDS = ["skills", "level", "github_username", "time_zone", "email", "ai_budget_usd"] as const;
export type SettingsField = (typeof FIELDS)[number];
export type SettingsState = { saved?: boolean; errors?: Partial<Record<SettingsField, string>>; values?: Record<SettingsField, string> };

function isTimeZone(name: string): boolean {
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: name });
    return /^[A-Z]/i.test(name);
  } catch {
    return false;
  }
}
const BUDGET_HELP = "Enter an amount from 0 to 50";
const settings = z.object({
  skills: z.string().transform((s) => [...new Set(s.split(",").map((w) => w.trim().toLowerCase()).filter(Boolean))])
    .pipe(z.array(z.string().max(40, "Keep each skill under 40 characters")).min(1, "Add at least one skill").max(30, "Use at most 30 skills")),
  level: z.enum(["beginner", "intermediate", "advanced"], "Choose a level"),
  github_username: z.string().transform((s) => s.trim().replace(/^@/, "")).pipe(z.string().regex(/^([a-z\d][a-z\d-]{0,38})?$/i, "Enter your GitHub username without spaces")).transform((s) => s || null),
  time_zone: z.string().trim().refine(isTimeZone, "Choose a time zone from the list"),
  email: z.union([z.literal(""), z.email()], "Enter a full email address").transform((s) => s || null),
  ai_budget_usd: z.string().min(1, BUDGET_HELP).transform(Number).pipe(z.number(BUDGET_HELP).min(0, BUDGET_HELP).max(50, BUDGET_HELP)),
});

export async function saveSettings(_previous: SettingsState, form: FormData): Promise<SettingsState> {
  const values = Object.fromEntries(FIELDS.map((f) => [f, String(form.get(f) ?? "").slice(0, 2000)])) as Record<SettingsField, string>;
  const parsed = settings.safeParse({ ...values, email: values.email.trim() });
  if (!parsed.success) {
    const errors: SettingsState["errors"] = {};
    for (const issue of parsed.error.issues) errors[issue.path[0] as SettingsField] ??= issue.message;
    return { errors, values };
  }
  const db = await ownerDatabase();
  must(await db.from("profile").update(parsed.data).eq("singleton", true));
  refresh();
  return { saved: true };
}
