import orgs from "./orgs.json";

/** The choices in the waitlist form. The database accepts only these (migration 0006). */
export const WAITLIST_SKILLS = [...orgs.skills.map((s) => s.name), "Something else"];
