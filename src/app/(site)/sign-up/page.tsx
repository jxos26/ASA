import type { Metadata } from "next";
import { StaffAccess } from "@/components/staff-access";

export const metadata: Metadata = { title: "Ask for a staff account" };

// Staff ask for an account here (the same court as sign in, request side). Players never need one.
export default function SignUpPage() {
  return <StaffAccess start="request" />;
}
