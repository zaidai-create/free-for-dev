import Link from "next/link";

export default function NotFound() {
  return (
    <main className="grid min-h-dvh place-items-center px-4">
      <div className="max-w-md">
        <h1 className="text-2xl font-semibold tracking-tight">Page not found</h1>
        <p className="mt-2 text-muted">
          It may have moved, or it may belong to a client you are not assigned to.
        </p>
        <Link href="/" className="mt-6 inline-block font-medium text-accent hover:underline">
          Back to the overview
        </Link>
      </div>
    </main>
  );
}
