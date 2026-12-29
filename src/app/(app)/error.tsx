"use client";

export default function ErrorPage({ retry }: { retry: () => void }) {
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-semibold">This page could not load</h1>
      <p>The database may be asleep or offline. Your data is not lost.</p>
      <button type="button" className="button" onClick={() => retry()}>Try again</button>
    </div>
  );
}
