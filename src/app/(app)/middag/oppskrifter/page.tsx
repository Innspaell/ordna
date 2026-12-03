import Link from "next/link";
import { createClient } from "@/lib/supabase/server";

export const metadata = { title: "Oppskrifter · Ordna" };

export default async function RecipesPage({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const q = ((await searchParams).q ?? "").trim().slice(0, 80);
  const supabase = await createClient();
  let query = supabase.from("recipes").select("id, title, ingredients, servings").order("title");
  if (q) query = query.ilike("title", `%${q.replace(/[%_]/g, "")}%`);
  const { data } = await query;
  const recipes = (data ?? []) as { id: string; title: string; ingredients: string[]; servings: number }[];
  return (
    <main className="page max-w-xl space-y-4 md:max-w-2xl">
      <div>
        <Link href="/middag" className="text-sm text-brand">‹ Middag</Link>
        <header className="mt-1 flex items-center justify-between">
          <h1 className="h1 md:text-3xl">Oppskrifter</h1>
          <Link href="/middag/oppskrifter/ny" className="btn-primary py-2">+ Ny</Link>
        </header>
      </div>
      <form>
        <input name="q" defaultValue={q} className="input" placeholder="Søk i oppskriftene" aria-label="Søk" />
      </form>
      {recipes.length === 0 ? (
        <p className="card py-6 text-center text-sm text-muted">{q ? "Ingen treff." : "Ingen oppskrifter ennå. Legg inn de dere lager ofte, så går det fort å planlegge og handle."}</p>
      ) : (
        <ul className="card divide-y divide-[#f0f2f5] py-1">
          {recipes.map((r) => (
            <li key={r.id}>
              <Link href={`/middag/oppskrifter/${r.id}`} className="flex min-h-12 items-center justify-between gap-3 py-2">
                <span className="font-semibold">{r.title}</span>
                <span className="text-xs text-muted">{r.ingredients.length} ingredienser · {r.servings} porsj.</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </main>
  );
}
