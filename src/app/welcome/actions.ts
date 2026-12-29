"use server";

import { z } from "zod";
import { createServerSupabase } from "@/lib/supabase/server";
import { WAITLIST_SKILLS } from "./skills";

export type JoinState = { done?: true; error?: string; email?: string; skill?: string };

const entry = z.object({ email: z.email().max(254), skill: z.enum(WAITLIST_SKILLS) });

export async function joinWaitlist(_previous: JoinState, form: FormData): Promise<JoinState> {
  // People never see this field. A program that fills in everything gets the normal answer and is not saved.
  if (form.get("website")) return { done: true };
  const email = String(form.get("email") ?? "").trim();
  const skill = String(form.get("skill") ?? "");
  const checked = entry.safeParse({ email, skill });
  if (!checked.success) {
    const wrongEmail = checked.error.issues.some((issue) => issue.path[0] === "email");
    return { error: wrongEmail ? "Enter an email address like name@example.com" : "Choose your main skill", email, skill };
  }
  const supabase = await createServerSupabase();
  const { error } = await supabase.rpc("join_waitlist", checked.data);
  if (error) {
    console.error("join_waitlist failed:", error.code);
    const busy = error.message === "waitlist_busy";
    return { error: busy ? "Too many people are joining right now. Try again in an hour." : "That did not work. Try again in a minute.", email, skill };
  }
  return { done: true };
}
