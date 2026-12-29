export type Person = { login: string; __typename: string } | null;

const TRUSTED = new Set(["OWNER", "MEMBER", "COLLABORATOR"]);

/** GitHub's word for someone who belongs to the project. */
export const isTrusted = (authorAssociation: string): boolean => TRUSTED.has(authorAssociation);
export const isBot = (person: Person): boolean => person?.__typename === "Bot" || /\[bot\]$/i.test(person?.login ?? "");
