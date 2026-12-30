import type { Metadata } from "next";
import { Suspense } from "react";
import { StaffAccess } from "@/components/staff-access";

export const metadata: Metadata = { title: "Staff sign in" };

// Where to go after signing in comes from the address (?next=/umpire/...), which is only known per request.
async function ForRequest({ searchParams }: { searchParams: PageProps<"/sign-in">["searchParams"] }) {
  const { next } = await searchParams;
  return <StaffAccess start="signin" next={typeof next === "string" ? next : "/staff"} />;
}

export default function SignInPage({ searchParams }: PageProps<"/sign-in">) {
  return (
    <Suspense fallback={<StaffAccess start="signin" />}>
      <ForRequest searchParams={searchParams} />
    </Suspense>
  );
}
