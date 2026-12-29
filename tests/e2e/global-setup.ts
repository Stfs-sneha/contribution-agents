import { resetAndSeed } from "../db/helpers";

export default async function globalSetup() {
  await resetAndSeed();
}
