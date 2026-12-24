import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { opAdd, opClose, opFinish, opSet, opStart } from "@/app/staff/actions";
import { ActionForm } from "@/components/action-form";
import { Field } from "@/components/field";
import { OpenPlayRefresh } from "@/components/open-play-refresh";
import { Button } from "@/components/ui/button";
import { openPlay } from "@/lib/open-play";
import { requireStaff } from "@/lib/staff";

export const metadata: Metadata = { title: "Run Open Play" };

async function Run({ params }: { params: PageProps<"/staff/open-play/[id]">["params"] }) {
  const { id } = await params;
  await requireStaff(`/staff/open-play/${id}`);
  const d = /^[0-9a-f-]{36}$/.test(id) ? await openPlay(id) : null;
  if (!d) notFound();
  const open = d.session.status === "open";
  const per = d.session.players_per_court;
  const others = d.players.filter((p) => p.status === "resting" || p.status === "left");

  return (
    <div className="space-y-8">
      <OpenPlayRefresh sessionId={id} />
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-sm text-muted-foreground"><Link href="/staff/open-play" className="underline">Open Play</Link></p>
          <h1 className="text-3xl font-extrabold [font-stretch:85%]">{d.session.name}</h1>
          <p className="text-muted-foreground">Board for players: <Link href={`/open-play/${id}`} className="text-asa-link underline">open the public board</Link></p>
        </div>
        {open && <ActionForm action={opClose} confirm="Close this session? Games on court end."><input type="hidden" name="session" value={id} /><Button variant="outline" type="submit">Close session</Button></ActionForm>}
      </div>

      <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4" aria-label="Courts">
        {Array.from({ length: d.session.courts }, (_, i) => i + 1).map((c) => {
          const g = d.games.find((x) => x.court === c);
          return (
            <div key={c} className="rounded-lg border bg-card p-4">
              <p className="font-semibold">Court {c}</p>
              {g ? (<>
                <ul className="my-2">{g.players.map((p) => <li key={p}>{d.name.get(p)}</li>)}</ul>
                <ActionForm action={opFinish}><input type="hidden" name="game" value={g.id} /><Button size="sm" type="submit">Game over</Button></ActionForm>
              </>) : open && (
                <ActionForm action={opStart} className="mt-2"><input type="hidden" name="session" value={id} /><input type="hidden" name="court" value={c} />
                  <Button size="sm" variant="outline" type="submit" disabled={d.line.length < per}>Next {per} on court</Button></ActionForm>
              )}
            </div>
          );
        })}
      </section>

      <div className="grid gap-8 lg:grid-cols-2">
        <section>
          <h2 className="mb-2 text-xl font-bold">Waiting line ({d.line.length})</h2>
          <ol className="divide-y rounded-lg border bg-card">
            {d.line.map((p, i) => (
              <li key={p.id} className="flex items-center justify-between gap-2 p-2">
                <span>{i + 1}. {p.name} <span className="text-sm text-muted-foreground">({p.games_played} played)</span></span>
                <span className="flex gap-1">
                  <ActionForm action={opSet}><input type="hidden" name="player" value={p.id} /><input type="hidden" name="status" value="resting" /><Button size="sm" variant="ghost" type="submit">Rest</Button></ActionForm>
                  <ActionForm action={opSet}><input type="hidden" name="player" value={p.id} /><input type="hidden" name="status" value="left" /><Button size="sm" variant="ghost" type="submit">Left</Button></ActionForm>
                </span>
              </li>
            ))}
            {!d.line.length && <li className="p-3 text-muted-foreground">Nobody waiting.</li>}
          </ol>
        </section>
        <section className="space-y-4">
          {open && (
            <div className="rounded-lg border bg-card p-4">
              <h2 className="mb-2 text-xl font-bold">Add a player</h2>
              <ActionForm action={opAdd} className="flex flex-wrap items-end gap-2">
                <input type="hidden" name="session" value={id} />
                <Field label="Name" name="name" required className="flex-1" />
                <Button type="submit">Add to the line</Button>
              </ActionForm>
            </div>
          )}
          {others.length > 0 && (
            <div>
              <h2 className="mb-2 font-bold">Resting or gone</h2>
              <ul className="divide-y rounded-lg border bg-card">
                {others.map((p) => (
                  <li key={p.id} className="flex items-center justify-between p-2">
                    <span>{p.name} <span className="text-sm text-muted-foreground">({p.status})</span></span>
                    {open && <ActionForm action={opSet}><input type="hidden" name="player" value={p.id} /><input type="hidden" name="status" value="waiting" /><Button size="sm" variant="outline" type="submit">Back in line</Button></ActionForm>}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}

export default function RunOpenPlay({ params }: PageProps<"/staff/open-play/[id]">) {
  return <Suspense fallback={<p className="text-muted-foreground">Loading…</p>}><Run params={params} /></Suspense>;
}
