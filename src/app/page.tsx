import { Suspense } from "react";
import { StudentDirectory } from "./student-directory";

export default function Home({ searchParams }: PageProps<"/">) {
  return (
    <main className="relative mx-auto flex w-full max-w-5xl flex-1 flex-col gap-5 px-4 py-6 sm:px-6 sm:py-10">
      <h1 className="text-2xl font-bold tracking-tight text-zinc-900 sm:text-3xl dark:text-zinc-50">Nukleus Mis</h1>
      <Suspense fallback={<DirectorySkeleton />}>
        <StudentDirectory searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

/** Neutral placeholder: the session is checked before anything else renders. */
function DirectorySkeleton() {
  return (
    <p aria-busy="true" className="text-sm text-zinc-500">
      Učitavanje…
    </p>
  );
}
