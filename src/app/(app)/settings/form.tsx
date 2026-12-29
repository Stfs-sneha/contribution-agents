"use client";

import { useActionState } from "react";
import { SubmitButton } from "@/components/SubmitButton";
import { saveSettings, type SettingsField } from "../actions";

const LABELS: Record<SettingsField, [string, string]> = {
  skills: ["Skills", "Languages and tools, separated by commas. Scout compares them with each project."],
  level: ["Level", ""],
  github_username: ["GitHub username", "Used to find replies to your public work. Nothing is ever posted."],
  time_zone: ["Time zone", "The email arrives at 8:00 in the morning here."],
  email: ["Email address", "Where the daily email goes."],
  ai_budget_usd: ["AI limit in US$ a month", "From 0 to 50. AI steps stop when it is reached."],
};

export function SettingsForm({ current, timeZones }: { current: Record<SettingsField, string>; timeZones: string[] }) {
  const [state, action] = useActionState(saveSettings, {});
  const values = state.values ?? current;
  const field = (name: SettingsField, control: (props: { id: string; name: string; defaultValue: string; className: string; "aria-describedby": string; "aria-invalid": boolean }) => React.ReactNode) => (
    <div>
      <label htmlFor={name} className="font-medium">{LABELS[name][0]}</label>
      {control({ id: name, name, defaultValue: values[name], className: "field mt-1", "aria-describedby": `${name}-help`, "aria-invalid": Boolean(state.errors?.[name]) })}
      <p id={`${name}-help`} className="text-sm">{state.errors?.[name] ? <span className="text-stop">{state.errors[name]}</span> : <span className="text-muted">{LABELS[name][1]}</span>}</p>
    </div>
  );
  return (
    <form action={action} key={JSON.stringify(values)} className="max-w-md space-y-5">
      {field("skills", (p) => <input {...p} placeholder="python, javascript" autoCapitalize="none" />)}
      {field("level", (p) => <select {...p}><option value="beginner">Beginner</option><option value="intermediate">Intermediate</option><option value="advanced">Advanced</option></select>)}
      {field("github_username", (p) => <input {...p} autoCapitalize="none" spellCheck={false} />)}
      {field("email", (p) => <input {...p} type="email" autoComplete="email" />)}
      {field("time_zone", (p) => <><input {...p} list="time-zones" /><datalist id="time-zones">{timeZones.map((z) => <option key={z} value={z} />)}</datalist></>)}
      {field("ai_budget_usd", (p) => <input {...p} type="number" inputMode="decimal" min={0} max={50} step="any" />)}
      <div className="flex items-center gap-4"><SubmitButton main>Save</SubmitButton><p role="status" className="text-ok">{state.saved ? "Saved" : ""}</p></div>
    </form>
  );
}
