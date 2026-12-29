"use client";

import { useEffect, useRef, useState } from "react";
import orgs from "./orgs.json";
import type { FieldScene } from "./scene";
import { DAYS, dayIndex, dayText, SEASON } from "./season";

const RULES = [
  ["bg-[#8fdc8a]", "AI help is allowed"],
  ["bg-[#f8c93e]", "Allowed if you disclose it"],
  ["bg-[#f37a5e]", "No AI-written content, or no AI at all"],
  ["bg-[#dbe5de]", "Unclear, so ask first"],
] as const;

export function Story() {
  const story = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const tip = useRef<HTMLParagraphElement>(null);
  const field = useRef<FieldScene>(null);
  const [skill, setSkill] = useState(0);
  const [ready, setReady] = useState(false);
  const chosen = orgs.skills[skill]!;

  useEffect(() => {
    const box = story.current!, view = canvas.current!, label = tip.current!;
    const texts = [...box.querySelectorAll<HTMLElement>("[data-chapter]")];
    const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
    let stopped = false;
    const progress = () => -box.getBoundingClientRect().top / innerHeight;

    function onScroll() {
      const at = progress();
      field.current?.setProgress(at);
      label.hidden = true;
      // Words of the next chapter only show once they have cleared the blocks.
      if (!still) texts.forEach((el, i) => { el.style.opacity = String(Math.min(1, Math.max(0, 1.9 - Math.abs(at - i) * 3.4))); });
    }
    function onMove(event: PointerEvent) {
      const at = Math.round(progress());
      const area = view.getBoundingClientRect();
      const x = event.clientX - area.left, y = event.clientY - area.top;
      const over = event.target instanceof Element && event.target.closest("a, button");
      const block = over || at === 2 || at === 3 ? null : field.current?.pick(x, y) ?? null;
      label.hidden = block === null;
      if (block === null) return;
      label.textContent = at === 4 ? dayText(block) : orgs.names[block]!;
      label.style.transform = `translate(${Math.min(x + 14, area.width - label.offsetWidth - 8)}px, ${Math.max(8, y - 40)}px)`;
    }
    const wordsEnd = () => texts.map((el) => (el.lastElementChild as HTMLElement).offsetTop - el.offsetTop + (el.lastElementChild as HTMLElement).offsetHeight);
    const sizes = new ResizeObserver(() => { field.current?.resize(wordsEnd()); onScroll(); });

    import("./scene").then(({ createScene }) => {
      if (stopped) return;
      field.current = createScene(view, { orgs: orgs.skills[0]!.orgs, today: dayIndex(new Date()), still });
      setReady(true);
      sizes.observe(view);
      onScroll();
    }).catch(() => { /* No 3D here: the drawn field stays. */ });

    addEventListener("scroll", onScroll, { passive: true });
    box.addEventListener("pointermove", onMove);
    return () => {
      stopped = true;
      removeEventListener("scroll", onScroll);
      box.removeEventListener("pointermove", onMove);
      sizes.disconnect();
      field.current?.dispose();
      field.current = null;
    };
  }, []);

  function choose(index: number) {
    setSkill(index);
    field.current?.setSkill(orgs.skills[index]!.orgs);
  }

  return (
    <div ref={story} className="welcome-story">
      <div className="welcome-stage" data-scene={ready ? "ready" : "drawn"}>
        {!ready && <Drawn orgs={chosen.orgs} />}
        <canvas ref={canvas} aria-hidden className="size-full" />
        <p ref={tip} hidden aria-hidden className="welcome-tip" />
      </div>
      <div className="welcome-chapters">
        <section data-chapter className="welcome-hero">
          <h1>Agents that find <span className="whitespace-nowrap">open-source</span> projects for GSoC 2027</h1>
          <p className="welcome-lead">They match organizations to your skills, read each project&apos;s rules on AI, and email you what its maintainers did.</p>
          <div className="welcome-pick">
            <div role="group" aria-label="Show GSoC 2026 organizations by skill" className="flex flex-wrap gap-2">
              {orgs.skills.map((s, i) => (
                <button key={s.name} type="button" aria-pressed={i === skill} onClick={() => choose(i)} className="welcome-chip">{s.name}</button>
              ))}
            </div>
            <p role="status">{chosen.orgs.length} of {DAYS} past organizations use {chosen.name}</p>
          </div>
        </section>
        <section data-chapter id="agents">
          <h2>Scout finds projects that use your skills</h2>
          <p>It reads Google&apos;s list of organizations every day. Each repository gets a health score from 0 to 100, with the reasons shown.</p>
        </section>
        <section data-chapter>
          <h2>Policy reads the AI rules first</h2>
          <p>Some organizations accept no AI help at all. Every project gets one label, with the rule quoted from its own pages.</p>
          <ul className="space-y-2">
            {RULES.map(([color, text]) => <li key={text} className="flex items-center gap-3"><span aria-hidden className={`size-4 shrink-0 rounded-[3px] ${color}`} />{text}</li>)}
          </ul>
        </section>
        <section data-chapter>
          <h2>Watcher follows the maintainers</h2>
          <p>Merged work, replies to you and free newcomer issues arrive in one email a day. Projects you follow stand out.</p>
        </section>
        <section data-chapter>
          <h2>183 days lead to the GSoC 2027 results</h2>
          <p>Each block is now one day, from 29 October to 29 April. Pale blocks have passed.</p>
          <dl className="welcome-dates">
            {SEASON.map((s) => <div key={s.dates}><dt>{s.dates}</dt><dd>{s.name}</dd></div>)}
          </dl>
        </section>
      </div>
    </div>
  );
}

export function Mark() {
  return <svg aria-hidden viewBox="0 0 22 22" className="size-5.5"><path fill="currentColor" opacity=".45" d="M0 0h10v10H0zM12 12h10v10H12zM0 12h10v10H0z" /><path fill="#f8c93e" d="M12 0h10v10H12z" /></svg>;
}

/** The field without 3D: shown while it loads, and where it cannot run. */
function Drawn({ orgs: lit }: { orgs: number[] }) {
  const on = new Set(lit);
  return (
    <svg aria-hidden viewBox="0 0 270 70" className="welcome-drawn">
      {orgs.names.map((_, i) => <rect key={i} x={Math.floor(i / 7) * 10 + 0.8} y={(i % 7) * 10 + 0.8} width="8.4" height="8.4" rx="1" fill={on.has(i) ? "#f8c93e" : "#1f6353"} />)}
    </svg>
  );
}
