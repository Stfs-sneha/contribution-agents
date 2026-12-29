import { signOut } from "@/app/login/actions";
import { checkAccess } from "@/lib/auth";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const { isOwner } = await checkAccess();
  return (
    <>
      <header className="flex items-center justify-between border-b border-neutral-300 px-4 py-3 dark:border-neutral-700">
        <span className="font-semibold">Contribution Agents</span>
        <form action={signOut}>
          <button type="submit" className="underline">Sign out</button>
        </form>
      </header>
      <main className="mx-auto w-full max-w-5xl px-4 py-6">
        {isOwner ? children : <p>This account has no access. Sign out and use the owner&apos;s account.</p>}
      </main>
    </>
  );
}
