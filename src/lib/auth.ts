import "server-only";
import { redirect } from "next/navigation";
import { cache } from "react";
import { createServerSupabase } from "./supabase/server";

/** Checks the session with Supabase itself, once per request. Signed-out visitors go to /login. */
export const checkAccess = cache(async (): Promise<{ isOwner: boolean }> => {
  const supabase = await createServerSupabase();
  const { data } = await supabase.auth.getUser();
  if (!data.user) redirect("/login");
  const { data: isOwner, error } = await supabase.rpc("is_owner");
  if (error) throw new Error("Could not check access to this account");
  return { isOwner: isOwner === true };
});
