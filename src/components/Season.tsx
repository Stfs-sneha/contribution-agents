const day = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });

/** The GSoC season as a line: how far we are, and what is ahead. The next date is also written out as text. */
export function Season({ dates, now }: { dates: { at: string; passed: boolean; position: number }[]; now: number }) {
  const next = dates.find((d) => !d.passed);
  return (
    <div aria-hidden className="relative mx-5 mt-5 h-13 sm:h-9">
      <div className="absolute inset-x-0 top-1 h-0.5 bg-line" />
      <div className="absolute left-0 top-1 h-0.5 bg-accent" style={{ width: `${now}%` }} />
      <div className="absolute top-0 size-2.5 -translate-x-1/2 rounded-full bg-accent" style={{ left: `${now}%` }} />
      {dates.map((d, i) => (
        <div key={d.at} className="absolute top-0 -translate-x-1/2 text-center" style={{ left: `${d.position}%` }}>
          <div className={`mx-auto h-2.5 w-0.5 ${d.passed ? "bg-accent" : "bg-muted"}`} />
          <div data-season-label className={`${i % 2 ? "mt-1" : "mt-5 sm:mt-1"} whitespace-nowrap text-xs ${d === next ? "font-semibold" : "text-muted"}`}>{day.format(new Date(d.at))}</div>
        </div>
      ))}
    </div>
  );
}
