import type { openPlay } from "@/lib/open-play";

type Data = NonNullable<Awaited<ReturnType<typeof openPlay>>>;

/** Courts with who is playing, and the waiting line in the order they will play. */
export function OpenPlayBoard({ d, dark = false }: { d: Data; dark?: boolean }) {
  const card = dark ? "bg-white/[0.07]" : "border bg-card";
  return (
    <div className="grid gap-6 lg:grid-cols-[2fr_1fr]">
      <section aria-label="Courts" className="grid gap-3 sm:grid-cols-2">
        {Array.from({ length: d.session.courts }, (_, i) => i + 1).map((c) => {
          const g = d.games.find((x) => x.court === c);
          return (
            <div key={c} className={`rounded-lg p-4 ${card}`}>
              <p className="text-sm font-semibold opacity-70">Court {c}</p>
              {g ? <ul className="mt-1 text-lg font-semibold">{g.players.map((p) => <li key={p}>{d.name.get(p) ?? "?"}</li>)}</ul>
                : <p className="mt-1 opacity-60">Free</p>}
            </div>
          );
        })}
      </section>
      <section aria-label="Waiting line">
        <h2 className="mb-2 font-bold">Next up</h2>
        {d.line.length ? (
          <ol className={`rounded-lg p-3 ${card}`}>
            {d.line.map((p, i) => (
              <li key={p.id} className={`flex justify-between py-1 ${i > 0 && i % d.session.players_per_court === 0 ? "mt-2 border-t pt-2" : ""}`}>
                <span>{i + 1}. {p.name}</span><span className="text-sm opacity-60">{p.games_played} played</span>
              </li>
            ))}
          </ol>
        ) : <p className="opacity-60">Nobody waiting.</p>}
      </section>
    </div>
  );
}
