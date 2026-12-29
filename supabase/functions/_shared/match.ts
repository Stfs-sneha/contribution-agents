const ALIASES: Record<string, string> = {
  js: "javascript", ts: "typescript", golang: "go", cpp: "c++", postgres: "postgresql",
  reactjs: "react", nodejs: "node", "node.js": "node",
};

const normalise = (words: string[]): Set<string> =>
  new Set(words.map((w) => w.trim().toLowerCase()).filter(Boolean).map((w) => ALIASES[w] ?? w));

/** How well your skills fit a project's tags, 0-100. Three matching skills are enough for 100. */
export function matchScore(skills: string[], tags: string[]): number {
  const mine = normalise(skills);
  const theirs = normalise(tags);
  if (mine.size === 0 || theirs.size === 0) return 0;
  const matches = [...mine].filter((s) => theirs.has(s)).length;
  return Math.min(100, Math.round((100 * matches) / Math.min(3, mine.size)));
}
