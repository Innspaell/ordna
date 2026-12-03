"use client";

import Link from "next/link";
import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { addIngredientsToList, setMeal } from "@/app/actions/meals";
import { mealSuggestions, weekIngredients } from "@/lib/meals";

type Day = { date: string; wd: string; num: number; isToday: boolean };
type Meal = { title: string; recipe_id: string | null };
type Recipe = { id: string; title: string; ingredients: string[] };

/** Ukas middager: trykk på en dag for å skrive eller velge. Nederst: handle til uka. */
export function MealWeek({ days, meals, recipes, recent }: { days: Day[]; meals: Record<string, Meal>; recipes: Recipe[]; recent: string[] }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [editing, setEditing] = useState<string | null>(null);
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);

  const save = (date: string, title: string, recipeId: string | null) =>
    start(async () => {
      setError(null);
      const r = await setMeal(date, title, recipeId);
      if (!r.ok) return setError(r.message);
      setEditing(null);
      router.refresh();
    });

  const open = (date: string) => {
    setEditing(date);
    setText(meals[date]?.title ?? "");
  };

  const suggestions = editing ? mealSuggestions(text, recipes, recent).filter((s) => s.title !== meals[editing]?.title) : [];

  return (
    <div className="space-y-4">
      {error && <p className="text-sm text-bad">{error}</p>}
      <ul className="overflow-hidden rounded-2xl border border-line bg-white">
        {days.map((d) => {
          const m = meals[d.date];
          return (
            <li key={d.date} className={`flex gap-3 border-t border-[#f0f2f5] px-3 py-2.5 first:border-t-0 ${d.isToday ? "bg-[#f3f5f7]" : ""}`}>
              <div className="flex w-11 shrink-0 flex-col items-center pt-0.5">
                <span className={`text-[11px] font-semibold uppercase ${d.isToday ? "text-brand" : "text-muted"}`}>{d.wd}</span>
                <span className={`text-xl font-bold ${d.isToday ? "text-brand" : ""}`}>{d.num}</span>
              </div>
              <div className="min-w-0 flex-1 self-center">
                {editing === d.date ? (
                  <form
                    className="space-y-2"
                    onSubmit={(e) => {
                      e.preventDefault();
                      const hit = recipes.find((r) => r.title.toLowerCase() === text.trim().toLowerCase());
                      save(d.date, text, hit?.id ?? null);
                    }}
                  >
                    <input autoFocus className="input" placeholder="Hva blir det til middag?" value={text} onChange={(e) => setText(e.target.value)} aria-label={`Middag ${d.wd} ${d.num}`} />
                    {suggestions.length > 0 && (
                      <div className="flex flex-wrap gap-1.5">
                        {suggestions.map((s) => (
                          <button key={s.title} type="button" disabled={pending} onClick={() => save(d.date, s.title, s.recipeId)} className="rounded-full border border-line bg-white px-3 py-1.5 text-[13px] font-semibold">
                            {s.recipeId ? "📖 " : ""}{s.title}
                          </button>
                        ))}
                      </div>
                    )}
                    <div className="flex gap-2">
                      <button className="btn-primary py-1.5" disabled={pending}>Lagre</button>
                      {m && <button type="button" className="btn-ghost py-1.5" disabled={pending} onClick={() => save(d.date, "", null)}>Fjern</button>}
                      <button type="button" className="btn-ghost py-1.5" onClick={() => setEditing(null)}>Avbryt</button>
                    </div>
                  </form>
                ) : m ? (
                  <div className="flex items-center justify-between gap-2">
                    <button type="button" className="min-h-11 flex-1 text-left text-[15px] font-semibold" onClick={() => open(d.date)}>{m.title}</button>
                    {m.recipe_id && <Link href={`/middag/oppskrifter/${m.recipe_id}`} className="shrink-0 text-[13px] font-semibold text-brand">Oppskrift ›</Link>}
                  </div>
                ) : (
                  <button type="button" className="min-h-11 w-full text-left text-sm text-muted" onClick={() => open(d.date)}>+ Legg til middag</button>
                )}
              </div>
            </li>
          );
        })}
      </ul>
      <ShopForWeek meals={meals} recipes={recipes} />
    </div>
  );
}

/** Ingrediensene fra ukas oppskrifter, med avkrysning, til handlelista. */
function ShopForWeek({ meals, recipes }: { meals: Record<string, Meal>; recipes: Recipe[] }) {
  const lines = useMemo(
    () => weekIngredients(Object.values(meals).flatMap((m) => recipes.filter((r) => r.id === m.recipe_id).map((r) => r.ingredients))),
    [meals, recipes],
  );
  return (
    <section className="card space-y-2 py-3">
      <h2 className="h2">Handle til uka</h2>
      {lines.length === 0 ? (
        <p className="text-sm text-muted">Velg oppskrifter på dagene, så kommer ingrediensene hit.</p>
      ) : (
        <IngredientPicker key={lines.join("|")} lines={lines} />
      )}
    </section>
  );
}

/** Liste med avkrysning og «Legg på handlelista». Brukes også på oppskriften. */
export function IngredientPicker({ lines }: { lines: string[] }) {
  const [picked, setPicked] = useState<Set<number>>(new Set(lines.map((_, i) => i)));
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<string | null>(null);
  const chosen = lines.filter((_, i) => picked.has(i));
  return (
    <div className="space-y-2">
      <ul className="divide-y divide-[#f0f2f5]">
        {lines.map((l, i) => (
          <li key={`${l}-${i}`}>
            <label className="flex min-h-11 items-center gap-3 text-[15px]">
              <input
                type="checkbox"
                className="h-5 w-5 accent-[#2f6f5e]"
                checked={picked.has(i)}
                onChange={() => setPicked((p) => { const n = new Set(p); if (n.has(i)) n.delete(i); else n.add(i); return n; })}
              />
              {l}
            </label>
          </li>
        ))}
      </ul>
      <p className="text-xs text-muted">Kryss av det dere må kjøpe. Det som allerede står på handlelista, hoppes over.</p>
      <button
        type="button"
        className="btn-primary w-full"
        disabled={pending || chosen.length === 0}
        onClick={() =>
          start(async () => {
            const r = await addIngredientsToList(chosen);
            setMsg(r.ok ? `Lagt på handlelista: ${r.data!.added}.${r.data!.skipped ? ` ${r.data!.skipped} sto der fra før.` : ""}` : r.message);
          })
        }
      >
        {pending ? "Legger til …" : `Legg på handlelista (${chosen.length})`}
      </button>
      {msg && (
        <p className="text-sm text-muted">
          {msg} <Link href="/handleliste" className="font-semibold text-brand">Se handlelista ›</Link>
        </p>
      )}
    </div>
  );
}
