export function AgentStatus({ stopped, problems }: { stopped: string[]; problems: string[] }) {
  if (problems.length === 0) return <p className="font-medium text-ok">Agents OK</p>;
  const title = stopped.length ? `${stopped.length} ${stopped.length === 1 ? "agent needs" : "agents need"} attention` : `${problems.length} ${problems.length === 1 ? "problem" : "problems"}`;
  return (
    <div>
      <p className="font-medium text-stop">{title}</p>
      <ul className="text-sm text-muted">{problems.map((p) => <li key={p}>{p}</li>)}</ul>
    </div>
  );
}
