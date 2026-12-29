import StaffLayout from "@/app/staff/layout";

// My matches sits in the staff frame (sidebar, bottom bar on phones); the full-screen scorer at /umpire/[id] does not.
export default function UmpireListLayout(props: LayoutProps<"/umpire">) {
  return <StaffLayout {...props} />;
}
