"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { deleteRecipe, saveRecipe, setMeal } from "@/app/actions/meals";
import { ingredientLines, scaleIngredient } from "@/lib/meals";
import { IngredientPicker } from "./MealWeek";

type R = { id: string | null; title: string; ingredients: string[]; servings: number; instructions: string };

/** Oppskrift: navn, porsjoner, ingredienser (én per linje) og fremgangsmåte. Til handlelista og middagsplanen. */
export function RecipeEditor({ recipe, today }: { recipe: R; today: string }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [form, setForm] = useState({ title: recipe.title, ingredients: recipe.ingredients.join("\n"), servings: recipe.servings, instructions: recipe.instructions });
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [portions, setPortions] = useState(recipe.servings);
  const [day, setDay] = useState(today);
  const [confirm, setConfirm] = useState(false);

  const save = (e: React.FormEvent) => {
    e.preventDefault();
    start(async () => {
      const r = await saveRecipe(recipe.id, form);
      if (!r.ok) return setMsg({ ok: false, text: r.message });
      setMsg({ ok: true, text: "Lagret" });
      if (!recipe.id) router.replace(`/middag/oppskrifter/${r.data}`);
      else router.refresh();
    });
  };

  const scaled = recipe.ingredients.map((l) => scaleIngredient(l, portions / recipe.servings));

  return (
    <div className="space-y-4">
      <form onSubmit={save} className="card space-y-3">
        <div>
          <label className="label" htmlFor="r-title">Navn</label>
          <input id="r-title" className="input" required value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} placeholder="Taco" />
        </div>
        <div className="w-32">
          <label className="label" htmlFor="r-serv">Porsjoner</label>
          <input id="r-serv" type="number" min={1} max={30} className="input" value={form.servings} onChange={(e) => setForm({ ...form, servings: Number(e.target.value) })} />
        </div>
        <div>
          <label className="label" htmlFor="r-ingr">Ingredienser (én per linje)</label>
          <textarea id="r-ingr" rows={7} className="input" value={form.ingredients} onChange={(e) => setForm({ ...form, ingredients: e.target.value })} placeholder={"400 g kjøttdeig\n1 pakke tacokrydder\n8 tacolefser"} />
          <p className="mt-1 text-xs text-muted">{ingredientLines(form.ingredients).length} ingredienser. Tall først på linjen regnes om når du endrer porsjoner.</p>
        </div>
        <div>
          <label className="label" htmlFor="r-instr">Fremgangsmåte</label>
          <textarea id="r-instr" rows={5} className="input" value={form.instructions} onChange={(e) => setForm({ ...form, instructions: e.target.value })} />
        </div>
        <div className="flex items-center gap-3">
          <button className="btn-primary" disabled={pending || !form.title.trim()}>{pending ? "Lagrer …" : "Lagre"}</button>
          {msg && <span className={`text-sm ${msg.ok ? "text-muted" : "text-bad"}`}>{msg.text}</span>}
        </div>
      </form>

      {recipe.id && (
        <>
          <section className="card space-y-2 py-3">
            <h2 className="h2">Sett på middagsplanen</h2>
            <div className="flex gap-2">
              <input type="date" className="input flex-1" value={day} onChange={(e) => setDay(e.target.value)} aria-label="Dag" />
              <button
                type="button"
                className="btn-primary"
                disabled={pending || !day}
                onClick={() => start(async () => {
                  const r = await setMeal(day, recipe.title, recipe.id);
                  setMsg(r.ok ? { ok: true, text: "Satt på middagsplanen" } : { ok: false, text: r.message });
                })}
              >
                Legg til
              </button>
            </div>
          </section>

          {recipe.ingredients.length > 0 && (
            <section className="card space-y-2 py-3">
              <div className="flex items-center justify-between">
                <h2 className="h2">Til handlelista</h2>
                <div className="flex items-center gap-2 text-sm">
                  <button type="button" className="btn-ghost h-9 w-9 p-0" aria-label="Færre porsjoner" onClick={() => setPortions((p) => Math.max(1, p - 1))}>−</button>
                  <span className="w-20 text-center tabular-nums">{portions} porsj.</span>
                  <button type="button" className="btn-ghost h-9 w-9 p-0" aria-label="Flere porsjoner" onClick={() => setPortions((p) => Math.min(30, p + 1))}>+</button>
                </div>
              </div>
              <IngredientPicker key={scaled.join("|")} lines={scaled} />
            </section>
          )}

          <div className="text-center">
            {!confirm ? (
              <button type="button" className="text-sm text-muted hover:text-bad" onClick={() => setConfirm(true)}>Slett oppskriften</button>
            ) : (
              <span className="flex items-center justify-center gap-3 text-sm">
                Slette «{recipe.title}»?
                <button type="button" className="font-semibold text-bad" disabled={pending} onClick={() => start(async () => { const r = await deleteRecipe(recipe.id!); if (r.ok) router.push("/middag/oppskrifter"); })}>Ja, slett</button>
                <button type="button" className="text-muted" onClick={() => setConfirm(false)}>Avbryt</button>
              </span>
            )}
          </div>
        </>
      )}
    </div>
  );
}
