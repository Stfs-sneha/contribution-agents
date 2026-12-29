/** How active and welcoming a project is, from 0 to 100. */
export function HealthScore({ score, checked = true }: { score: number | null; checked?: boolean }) {
  if (score === null) return <span className="text-muted">{checked ? "Health not known" : "Health not checked"}</span>;
  const tone = score >= 70 ? "text-ok" : score >= 40 ? "text-warn" : "text-stop";
  return <span>Health <strong className={`tabular-nums ${tone}`}>{score}</strong></span>;
}
