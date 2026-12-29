import { useId } from "react";

export function UpdatedAt({ at, timeZone }: { at: string | null; timeZone: string }) {
  const text = at === null ? "Not updated yet"
    : "Updated " + new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit", hour12: true, timeZone }).format(new Date(at));
  return <p className="text-sm text-muted">{text}</p>;
}

/** One block of a page. Pass updated to show how fresh its data is. */
export function Section({ title, updated, timeZone, children }: { title: string; updated?: string | null; timeZone?: string; children: React.ReactNode }) {
  const id = useId();
  return (
    <section aria-labelledby={id} className="border-t border-line pt-4">
      <div className="mb-3 flex flex-wrap items-baseline justify-between gap-x-4">
        <h2 id={id} className="text-lg font-semibold">{title}</h2>
        {updated !== undefined && timeZone && <UpdatedAt at={updated} timeZone={timeZone} />}
      </div>
      {children}
    </section>
  );
}
