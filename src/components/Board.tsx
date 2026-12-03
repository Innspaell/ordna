"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { createPost, deletePost } from "@/app/actions/board";
import { BOARD_TABS, expiryChoices, expiryLabel, type BoardKind } from "@/lib/board";
import type { Board, BoardPerson, BoardPost } from "@/lib/board-load";

const when = new Intl.DateTimeFormat("nb-NO", { timeZone: "Europe/Oslo", weekday: "short", day: "numeric", month: "short" });
const NOTE_BG = ["#fff8d6", "#e7f1fb", "#e5f4e4", "#f9ece7"];

const Avatar = ({ p, size = 18 }: { p: BoardPerson; size?: number }) => (
  <span title={p.name} className="inline-flex shrink-0 items-center justify-center rounded-full font-bold text-white" style={{ background: p.color, width: size, height: size, fontSize: size / 2 }}>
    {p.initial}
  </span>
);

function Meta({ post, today }: { post: BoardPost; today: string }) {
  return (
    <div className="flex flex-wrap items-center gap-1.5 text-xs text-muted">
      {post.author && <Avatar p={post.author} />}
      <span>{post.author?.name ?? "Ukjent"} · {when.format(new Date(post.createdAt))}</span>
      {post.tagged.length > 0 && <span>· til {post.tagged.map((t) => t.name).join(", ")}</span>}
      {post.kind !== "info" && <span>· {expiryLabel(post.expiresOn, today)}</span>}
    </div>
  );
}

/** Utdrag på forsiden: de nyeste beskjedene og bildene. */
export function BoardPreview({ posts }: { posts: BoardPost[] }) {
  const shown = posts.filter((p) => p.kind !== "info").slice(0, 4);
  return (
    <section className="space-y-2">
      <div className="flex items-baseline justify-between">
        <h2 className="h2">Tavla</h2>
        <Link href="/tavle" className="text-sm font-semibold">{shown.length ? "Se alt ›" : "Skriv en beskjed ›"}</Link>
      </div>
      {shown.length > 0 && (
        <div className="grid grid-cols-2 gap-2">
          {shown.map((p, i) => (
            <Link key={p.id} href="/tavle" className="flex flex-col gap-1.5 rounded-xl p-3" style={{ background: NOTE_BG[i % NOTE_BG.length] }}>
              {/* eslint-disable-next-line @next/next/no-img-element -- midlertidige lenker fra lagringen */}
              {p.imageUrl && <img src={p.imageUrl} alt="" className="h-20 w-full rounded-lg object-cover" />}
              <span className="line-clamp-3 text-sm break-words">{p.body}</span>
              <span className="flex items-center gap-1.5 text-[11px] text-muted">{p.author && <Avatar p={p.author} />}{p.author?.name}</span>
            </Link>
          ))}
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
  const posts = board.posts.filter((p) => p.kind === tab);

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

  const remove = (id: string) =>
    start(async () => {
      const res = await deletePost(id);
      if (res.ok) router.refresh();
      else setError(res.message);
    });

  return (
    <div className="space-y-4">
      <div className="flex gap-1 rounded-xl bg-[#e9edf1] p-1" role="tablist">
        {BOARD_TABS.map((t) => (
          <button key={t.kind} type="button" role="tab" aria-selected={tab === t.kind} onClick={() => { setTab(t.kind); setOpen(false); }} className={`flex-1 rounded-lg py-1.5 text-sm ${tab === t.kind ? "bg-white font-semibold text-brand shadow-sm" : "text-muted"}`}>
            {t.label}
          </button>
        ))}
      </div>

      {!open ? (
        <button type="button" className="btn-primary w-full" onClick={() => setOpen(true)}>
          {tab === "message" ? "+ Ny beskjed" : tab === "info" ? "+ Ny fast info" : "+ Nytt bilde"}
        </button>
      ) : (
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
        <ul className="space-y-2">
          {posts.map((p, i) => (
            <li key={p.id} className="space-y-2 rounded-xl p-3" style={{ background: tab === "message" ? NOTE_BG[i % NOTE_BG.length] : "#fff", border: tab === "image" ? "1px solid #e3e7ec" : undefined }}>
              {p.imageUrl && (
                <a href={p.imageUrl} target="_blank" rel="noopener noreferrer">
                  {/* eslint-disable-next-line @next/next/no-img-element -- midlertidige lenker fra lagringen */}
                  <img src={p.imageUrl} alt={p.body} className="max-h-80 w-full rounded-lg object-contain" />
                </a>
              )}
              <p className="text-[15px] break-words whitespace-pre-line">{p.body}</p>
              <div className="flex items-center justify-between gap-2">
                <Meta post={p} today={today} />
                {(p.mine || board.canAdmin) && <button type="button" className="text-xs text-muted hover:text-bad" disabled={pending} onClick={() => remove(p.id)}>Fjern</button>}
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
