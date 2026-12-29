export type Person = { login: string; __typename: string } | null;

const TRUSTED = new Set(["OWNER", "MEMBER", "COLLABORATOR"]);

/** GitHub's word for someone who belongs to the project. */
export const isTrusted = (authorAssociation: string): boolean => TRUSTED.has(authorAssociation);

// Many merge robots are ordinary accounts, such as k8s-ci-robot or kubevirt-bot.
const ROBOT_NAME = /\[bot\]$|[-_](bot|robot)$|(merge|build|deploy|release)bot$|^(bot|robot|bors|homu|mergify|rultor|rustbot|pytorchbot|gopherbot|googlebot|copybara-service)([-_].*)?$/i;
export const isBot = (person: Person): boolean => person?.__typename === "Bot" || ROBOT_NAME.test(person?.login ?? "");
