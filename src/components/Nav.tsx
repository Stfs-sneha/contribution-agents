"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const PAGES = [["/", "Today"], ["/projects", "Projects"], ["/settings", "Settings"]] as const;

export function Nav() {
  const path = usePathname();
  return (
    <nav aria-label="Main" className="flex gap-1">
      {PAGES.map(([href, name]) => {
        const current = href === "/" ? path === "/" : path.startsWith(href);
        return (
          <Link key={href} href={href} aria-current={current ? "page" : undefined}
            className={`flex min-h-11 items-center border-b-2 px-2 ${current ? "border-accent font-semibold text-foreground" : "border-transparent text-muted"}`}>
            {name}
          </Link>
        );
      })}
    </nav>
  );
}
