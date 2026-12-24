import type { Metadata } from "next";
import { Suspense } from "react";
import { SignInForm } from "./form";

export const metadata: Metadata = { title: "Staff sign in" };

// Where to go after signing in comes from the address (?next=/umpire/...), which is only known per request.
async function FormForRequest({ searchParams }: { searchParams: PageProps<"/sign-in">["searchParams"] }) {
  const { next } = await searchParams;
  return <SignInForm next={typeof next === "string" ? next : "/staff"} />;
}

export default function SignInPage({ searchParams }: PageProps<"/sign-in">) {
  return (
    <main className="mx-auto flex w-full max-w-sm flex-1 flex-col justify-center gap-6 px-4 py-12">
      <div>
        <h1 className="text-3xl font-bold [font-stretch:85%]">Staff sign in</h1>
        <p className="mt-1 text-muted-foreground">For ASA coaches, organizers and umpires. Players do not need an account. New staff: <a href="/sign-up" className="text-asa-link underline">ask for an account</a>.</p>
      </div>
      <Suspense fallback={<SignInForm next="/staff" />}>
        <FormForRequest searchParams={searchParams} />
      </Suspense>
    </main>
  );
}
