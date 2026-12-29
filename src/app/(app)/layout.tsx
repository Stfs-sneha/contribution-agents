import { signOut } from "@/app/login/actions";
import { Nav } from "@/components/Nav";
import { checkAccess } from "@/lib/auth";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const { isOwner } = await checkAccess();
  return (
    <>
      <header className="border-b border-line">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-x-6 px-4 pt-2">
          <span className="order-1 font-semibold">Contribution Agents</span>
          <form action={signOut} className="order-2 sm:order-3">
            <button type="submit" className="min-h-11 text-sm text-muted hover:underline">Sign out</button>
          </form>
          {isOwner && <div className="order-3 -ml-2 w-full sm:order-2 sm:mr-auto sm:w-auto"><Nav /></div>}
        </div>
      </header>
      <main className="mx-auto w-full max-w-5xl px-4 py-6">
        {isOwner ? children : <p>This account has no access. Sign out and use the owner&apos;s account.</p>}
      </main>
    </>
  );
}
