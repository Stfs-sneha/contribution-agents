import type { Metadata } from "next";
import { getMonthSpending, getProfile } from "@/lib/queries";
import { SettingsForm } from "./form";

export const metadata: Metadata = { title: "Settings" };

export default async function SettingsPage() {
  const profile = await getProfile();
  if (!profile) return null;
  const spent = await getMonthSpending();
  const current = {
    skills: profile.skills.join(", "), level: profile.level, github_username: profile.github_username ?? "", time_zone: profile.time_zone,
    email: profile.email ?? "", ai_budget_usd: String(profile.ai_budget_usd),
  };
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold">Settings</h1>
        {profile.skills.length === 0 && <p className="mt-1 text-lg font-medium text-warn">Add your skills to get matches</p>}
        <p className="text-muted">${spent.toFixed(2)} used this month of your ${Number(profile.ai_budget_usd).toFixed(2)} AI limit.</p>
      </div>
      <SettingsForm current={current} timeZones={[...new Set([profile.time_zone, ...Intl.supportedValuesOf("timeZone")])]} />
    </div>
  );
}
