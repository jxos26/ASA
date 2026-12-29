import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { PageHead } from "@/components/brand";
import { OpenPlayBoard } from "@/components/open-play-board";
import { OpenPlayRefresh } from "@/components/open-play-refresh";
import { openPlay } from "@/lib/open-play";

export const metadata: Metadata = { title: "Open Play" };

async function Board({ params }: { params: PageProps<"/open-play/[id]">["params"] }) {
  const { id } = await params;
  const d = /^[0-9a-f-]{36}$/.test(id) ? await openPlay(id) : null;
  if (!d) notFound();
  return (
    <>
      <PageHead title={d.session.name} lede={d.session.status === "open" ? "Live: this page updates by itself." : "This session has ended."} />
      <OpenPlayRefresh sessionId={d.session.id} />
      <div className="mx-auto w-full max-w-6xl px-4 py-10"><OpenPlayBoard d={d} /></div>
    </>
  );
}

export default function OpenPlayBoardPage({ params }: PageProps<"/open-play/[id]">) {
  return <Suspense fallback={<div className="mx-auto min-h-dvh w-full max-w-6xl px-4 py-16 text-muted-foreground">Loading…</div>}><Board params={params} /></Suspense>;
}
