import { Suspense } from "react";
import { StudentDirectory } from "./student-directory";

export default function Home({ searchParams }: PageProps<"/">) {
  return (
    <Suspense fallback={<Loading />}>
      <StudentDirectory searchParams={searchParams} />
    </Suspense>
  );
}

/** Neutral placeholder: the session is checked before anything else renders. */
function Loading() {
  return (
    <div aria-busy="true" className="flex min-h-dvh items-center justify-center text-sm text-zinc-500">
      Učitavanje…
    </div>
  );
}
