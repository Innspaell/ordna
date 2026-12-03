"use client";

import Link from "next/link";
import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { createPost, deletePost } from "@/app/actions/board";
import { BOARD_TABS, expiryChoices, expiryDay, expiryLabel, postedLabel, type BoardKind } from "@/lib/board";
import type { Board, BoardPerson, BoardPost } from "@/lib/board-load";

const NOTE_BG = ["#fff8d6", "#e7f1fb", "#e5f4e4", "#f9ece7"];
const NOTE_LINE = ["#f2e3a3", "#cfe0f2", "#c9e5c6", "#efd5ca"];
const cap = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);

const Avatar = ({ p, size = 18 }: { p: BoardPerson; size?: number }) => (
  <span title={p.name} className="inline-flex shrink-0 items-center justify-center rounded-full font-bold text-white" style={{ background: p.color, width: size, height: size, fontSize: size / 2 }}>
    {p.initial}
  </span>
);

function Meta({ post, today }: { post: BoardPost; today: string }) {
  const soon = post.expiresOn && post.expiresOn <= addDay(today);
  return (
    <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs text-muted">
      {post.author && <Avatar p={post.author} />}
      <span>{post.author?.name ?? "Ukjent"} · {postedLabel(post.createdAt, today)} · til {post.tagged.length ? post.tagged.map((t) => t.name).join(", ") : "alle"}</span>
      {post.kind !== "info" && post.expiresOn && <span className={soon ? "text-[#c2410c]" : ""}>· {expiryLabel(post.expiresOn, today)}</span>}
    </div>
  );
}

/** Liten × øverst til høyre på en lapp. */
const RemoveButton = ({ disabled, onClick, what }: { disabled: boolean; onClick: () => void; what: string }) => (
  <button type="button" aria-label={`Fjern «${what.slice(0, 40)}»`} title="Fjern" disabled={disabled} onClick={onClick} className="absolute top-0 right-0 flex h-11 w-11 items-center justify-center rounded-full text-lg leading-none text-muted hover:text-bad">
    ×
  </button>
);

const addDay = (iso: string) => {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10);
};

/** Utdrag på forsiden: de nyeste beskjedene og bildene. */
export function BoardPreview({ posts, today }: { posts: BoardPost[]; today: string }) {
  const shown = posts.filter((p) => p.kind !== "info").slice(0, 4);
  return (
    <section className="space-y-2">
      <div className="flex items-baseline justify-between">
        <h2 className="text-[15px] font-semibold">Tavla</h2>
        <Link href="/tavle" className="text-[13px] font-semibold text-brand">{shown.length ? "Se alt ›" : "Skriv en beskjed ›"}</Link>
      </div>
      {shown.length > 0 && (
        <div className="grid grid-cols-2 gap-2">
          {shown.map((p, i) => {
            const until = expiryDay(p.expiresOn, today);
            return (
              <Link key={p.id} href="/tavle" className="flex flex-col gap-1.5 rounded-xl px-3 py-2.5" style={{ background: NOTE_BG[i % NOTE_BG.length] }}>
                {/* eslint-disable-next-line @next/next/no-img-element -- midlertidige lenker fra lagringen */}
                {p.imageUrl && <img src={p.imageUrl} alt="" className="h-20 w-full rounded-lg object-cover" />}
                <span className="line-clamp-3 text-sm leading-snug break-words">{p.body}</span>
                <span className="flex items-center gap-1.5 text-[11px] text-muted">
                  {p.author && <Avatar p={p.author} />}
                  {cap(postedLabel(p.createdAt, today))}{until ? ` · til ${until}` : ""}
                </span>
              </Link>
            );
          })}
        </div>
      )}
    </section>
  );
}

/** Hele tavla: Beskjeder, Fast info og Bilder, og skjema for ny lapp. */
export function BoardPage({ board, today }: { board: Board; today: string }) {
  const router = useRouter();
  const [tab, setTab] = useState<BoardKind>("message");
  const [open, setOpen] = useState(false);
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [form, setForm] = useState({ body: "", label: "", tagged: [] as string[], expires: null as string | null, file: null as File | null });
  // Beskjeder viser også bilder (som liten rad); Bilder viser dem store
  const shown = board.posts.filter((p) => !hidden.has(p.id));
  const posts = shown.filter((p) => p.kind === tab || (tab === "message" && p.kind === "image"));
  const info = shown.filter((p) => p.kind === "info");

  const reset = () => setForm({ body: "", label: "", tagged: [], expires: null, file: null });

  function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    start(async () => {
      let image_path: string | null = null;
      if (tab === "image") {
        if (!form.file) return setError("Velg et bilde.");
        if (form.file.size > 5 * 1024 * 1024) return setError("Bildet er større enn 5 MB.");
        const ext = (form.file.name.split(".").pop() ?? "jpg").toLowerCase().replace(/[^a-z0-9]/g, "") || "jpg";
        const path = `${board.familyId}/${crypto.randomUUID()}.${ext}`;
        const { error: up } = await createClient().storage.from("tavle").upload(path, form.file, { contentType: form.file.type || "image/jpeg" });
        if (up) return setError("Kunne ikke laste opp bildet.");
        image_path = path;
      }
      const res = await createPost(board.familyId, { kind: tab, body: form.body, label: form.label, tagged: form.tagged, expires_on: form.expires, image_path });
      if (!res.ok) {
        if (image_path) await createClient().storage.from("tavle").remove([image_path]);
        return setError(res.message);
      }
      reset();
      setOpen(false);
      router.refresh();
    });
  }

  // Fjerning venter i 10 sekunder, så den kan angres. Forlater du siden, fjernes den med en gang.
  const [hidden, setHidden] = useState<Set<string>>(new Set());
  const [undoId, setUndoId] = useState<string | null>(null);
  const waiting = useRef<{ id: string; timer: ReturnType<typeof setTimeout> } | null>(null);

  const commit = (id: string) =>
    start(async () => {
      const res = await deletePost(id);
      if (res.ok) router.refresh();
      else {
        setError(res.message);
        setHidden((h) => { const n = new Set(h); n.delete(id); return n; });
      }
    });

  const flush = () => {
    const w = waiting.current;
    if (!w) return;
    clearTimeout(w.timer);
    waiting.current = null;
    commit(w.id);
  };

  const remove = (id: string) => {
    flush();
    setError(null);
    setHidden((h) => new Set(h).add(id));
    setUndoId(id);
    waiting.current = {
      id,
      timer: setTimeout(() => {
        waiting.current = null;
        setUndoId(null);
        commit(id);
      }, 10_000),
    };
  };

  const undo = () => {
    const w = waiting.current;
    if (!w) return;
    clearTimeout(w.timer);
    waiting.current = null;
    setHidden((h) => { const n = new Set(h); n.delete(w.id); return n; });
    setUndoId(null);
  };

  useEffect(() => () => {
    const w = waiting.current;
    if (w) {
      clearTimeout(w.timer);
      void deletePost(w.id);
    }
  }, []);

  return (
    <div className="space-y-4">
      <header className="flex items-center justify-between">
        <h1 className="h1 md:text-3xl">Tavla</h1>
        {!open && (
          <button type="button" className="btn-primary py-2" onClick={() => setOpen(true)}>
            + Nytt
          </button>
        )}
      </header>
      {undoId && (
        <div role="status" className="fixed inset-x-4 bottom-24 z-30 mx-auto flex max-w-md items-center justify-between rounded-xl bg-ink px-4 py-3 text-sm text-white shadow-lg md:bottom-8">
          Lappen er fjernet
          <button type="button" onClick={undo} className="font-semibold text-[#9fd8c4]">Angre</button>
        </div>
      )}
      <div className="flex gap-1 rounded-xl bg-[#e9edf1] p-1" role="tablist">
        {BOARD_TABS.map((t) => (
          <button key={t.kind} type="button" role="tab" aria-selected={tab === t.kind} onClick={() => { setTab(t.kind); setOpen(false); }} className={`flex-1 rounded-lg py-1.5 text-sm ${tab === t.kind ? "bg-white font-semibold text-brand shadow-sm" : "text-muted"}`}>
            {t.label}
          </button>
        ))}
      </div>

      {open && (
        <form onSubmit={submit} className="card space-y-3">
          {tab === "info" && (
            <div>
              <label className="label" htmlFor="b-label">Hva gjelder det?</label>
              <input id="b-label" className="input" placeholder="Wifi, SFO, trener …" value={form.label} onChange={(e) => setForm({ ...form, label: e.target.value })} />
            </div>
          )}
          {tab === "image" && (
            <div>
              <label className="label" htmlFor="b-file">Bilde</label>
              <input id="b-file" type="file" accept="image/*" className="block w-full text-sm" onChange={(e) => setForm({ ...form, file: e.target.files?.[0] ?? null })} />
            </div>
          )}
          <div>
            <label className="label" htmlFor="b-body">{tab === "info" ? "Opplysning" : tab === "image" ? "Tekst (valgfritt)" : "Beskjed"}</label>
            <textarea id="b-body" rows={3} className="input" value={form.body} onChange={(e) => setForm({ ...form, body: e.target.value })} placeholder={tab === "message" ? "Husk gymtøy fredag!" : ""} />
          </div>
          <div>
            <span className="label">Merk med navn (valgfritt, alle ser den)</span>
            <div className="flex flex-wrap gap-1.5">
              {board.people.map((p) => {
                const on = form.tagged.includes(p.id);
                return (
                  <button key={p.id} type="button" aria-pressed={on} onClick={() => setForm({ ...form, tagged: on ? form.tagged.filter((x) => x !== p.id) : [...form.tagged, p.id] })} className="flex h-9 items-center gap-1.5 rounded-full border-[1.5px] pr-3 pl-1 text-[13px] font-semibold" style={on ? { borderColor: p.color, background: `${p.color}14` } : { borderColor: "#e3e7ec", color: "#98a2b3" }}>
                    <Avatar p={p} size={26} /> {p.name}
                  </button>
                );
              })}
            </div>
          </div>
          {tab !== "info" && (
            <div>
              <span className="label">Hvor lenge skal den stå?</span>
              <div className="flex flex-wrap gap-1.5">
                {expiryChoices(today).map((c) => (
                  <button key={c.label} type="button" aria-pressed={form.expires === c.value} onClick={() => setForm({ ...form, expires: c.value })} className={`rounded-full border-[1.5px] px-3 py-1.5 text-[13px] font-semibold ${form.expires === c.value ? "border-brand bg-brand-soft text-brand" : "border-line text-muted"}`}>
                    {c.label}
                  </button>
                ))}
                <input type="date" aria-label="Velg dato" min={today} className="input w-auto py-1" value={form.expires && !expiryChoices(today).some((c) => c.value === form.expires) ? form.expires : ""} onChange={(e) => setForm({ ...form, expires: e.target.value || null })} />
              </div>
            </div>
          )}
          {error && <p className="text-sm text-bad">{error}</p>}
          <div className="flex gap-2">
            <button type="submit" className="btn-primary flex-1" disabled={pending}>{pending ? "Lagrer …" : "Legg på tavla"}</button>
            <button type="button" className="btn-ghost" onClick={() => { setOpen(false); reset(); setError(null); }}>Avbryt</button>
          </div>
        </form>
      )}

      {posts.length === 0 && <p className="py-6 text-center text-sm text-muted">Ingenting her ennå.</p>}

      {tab === "info" ? (
        posts.length > 0 && (
          <ul className="card divide-y divide-[#f0f2f5] py-1">
            {posts.map((p) => (
              <li key={p.id} className="flex items-start gap-3 py-2.5">
                <span className="w-28 shrink-0 text-sm text-muted">{p.label}</span>
                <span className="flex-1 text-[15px] font-semibold break-words whitespace-pre-line">{p.body}</span>
                {(p.mine || board.canAdmin) && <button type="button" className="text-xs text-muted hover:text-bad" disabled={pending} onClick={() => remove(p.id)} aria-label={`Fjern ${p.label}`}>Fjern</button>}
              </li>
            ))}
          </ul>
        )
      ) : (
        <ul className="space-y-2.5">
          {posts.map((p, i) =>
            tab === "message" && p.kind === "image" ? (
              <li key={p.id} className="relative flex gap-3 rounded-xl border border-line bg-white p-3 pr-8">
                {p.imageUrl && (
                  <a href={p.imageUrl} target="_blank" rel="noopener noreferrer" className="shrink-0">
                    {/* eslint-disable-next-line @next/next/no-img-element -- midlertidige lenker fra lagringen */}
                    <img src={p.imageUrl} alt={p.body} className="h-[72px] w-[72px] rounded-lg object-cover" />
                  </a>
                )}
                <div className="min-w-0 flex-1 space-y-1.5">
                  <p className="text-[15px] break-words whitespace-pre-line">{p.body}</p>
                  <div>
                    <Meta post={p} today={today} />
                    {(p.mine || board.canAdmin) && <RemoveButton what={p.body} disabled={pending} onClick={() => remove(p.id)} />}
                  </div>
                </div>
              </li>
            ) : (
              <li
                key={p.id}
                className="relative space-y-1.5 rounded-xl py-3 pr-8 pl-3.5"
                style={tab === "message" ? { background: NOTE_BG[i % NOTE_BG.length], border: `1px solid ${NOTE_LINE[i % NOTE_LINE.length]}` } : { background: "#fff", border: "1px solid #e3e7ec" }}
              >
                {p.imageUrl && (
                  <a href={p.imageUrl} target="_blank" rel="noopener noreferrer">
                    {/* eslint-disable-next-line @next/next/no-img-element -- midlertidige lenker fra lagringen */}
                    <img src={p.imageUrl} alt={p.body} className="max-h-80 w-full rounded-lg object-contain" />
                  </a>
                )}
                <p className="text-[15px] break-words whitespace-pre-line">{p.body}</p>
                <div>
                  <Meta post={p} today={today} />
                  {(p.mine || board.canAdmin) && <RemoveButton what={p.body} disabled={pending} onClick={() => remove(p.id)} />}
                </div>
              </li>
            ),
          )}
        </ul>
      )}

      {tab === "message" && info.length > 0 && (
        <section className="space-y-2">
          <button type="button" onClick={() => setTab("info")} className="text-xs font-bold tracking-[0.06em] text-muted uppercase">Fast info ›</button>
          <ul className="card divide-y divide-[#f0f2f5] py-1">
            {info.slice(0, 3).map((p) => (
              <li key={p.id} className="flex items-baseline justify-between gap-3 py-2">
                <span className="text-sm">{p.label}</span>
                <span className="truncate text-sm font-semibold">{p.body}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
