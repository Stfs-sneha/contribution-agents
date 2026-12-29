// Sets up a copy on this computer: writes .env.local and creates your login.
// Usage: npm run setup:local -- you@example.com your-local-password
// Run it after `npx supabase start --exclude edge-runtime`. It refuses any database that is not on this computer.
import { createClient } from "@supabase/supabase-js";
import { execFileSync } from "node:child_process";
import { existsSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";

const stop = (message) => { console.error(message); process.exit(1); };

const [email, password] = process.argv.slice(2);
if (!email?.includes("@") || !password || password.length < 8) {
  stop("Usage: npm run setup:local -- you@example.com your-local-password (at least 8 characters)");
}

const manifest = createRequire(import.meta.url).resolve("supabase/package.json");
let status;
try {
  const cli = join(dirname(manifest), "dist", "supabase.js");
  const raw = execFileSync(process.execPath, [cli, "status", "-o", "json"], { stdio: ["ignore", "pipe", "ignore"] }).toString();
  status = JSON.parse(raw.slice(raw.indexOf("{")));
} catch {
  stop("Local Supabase is not running. Start Docker, then run: npx supabase start --exclude edge-runtime");
}
const { API_URL: url, PUBLISHABLE_KEY: publishable, SECRET_KEY: secret } = status;
if (!/^http:\/\/(127\.0\.0\.1|localhost)(:|\/|$)/.test(url ?? "")) stop("This only works with Supabase on this computer.");

const db = createClient(url, secret, { auth: { persistSession: false, autoRefreshToken: false } });
const { data: owners, error: readError } = await db.from("profile").select("email");
if (readError) stop(`Could not read the database: ${readError.message}`);
if (owners.length) {
  console.log("An owner already exists, so no login was created.");
} else {
  const { data, error } = await db.auth.admin.createUser({ email, password, email_confirm: true });
  if (error) stop(`Could not create the login: ${error.message}`);
  const { error: ownerError } = await db.from("profile").insert({ user_id: data.user.id, email });
  if (ownerError) stop(`Could not make you the owner: ${ownerError.message}`);
  console.log(`Created the login ${email}.`);
}

if (existsSync(".env.local")) {
  console.log(".env.local already exists, so it was left as it is.");
} else {
  writeFileSync(".env.local", `NEXT_PUBLIC_SUPABASE_URL=${url}\nNEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=${publishable}\n`);
  console.log("Wrote .env.local.");
}
console.log("Next: npm run dev, then open http://localhost:3100/login");
