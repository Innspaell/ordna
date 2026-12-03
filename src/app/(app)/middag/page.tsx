import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { osloToday } from "@/lib/quick-add/parse";
import { addDays, isoWeek, parseWeekParam } from "@/lib/week";
import { loadMealWeek } from "@/lib/meals-load";
import { MealWeek } from "@/components/MealWeek";

export const metadata = { title: "Middag · Ordna" };

const WD = ["Man", "Tir", "Ons", "Tor", "Fre", "Lør", "Søn"];
const short = new Intl.DateTimeFormat("nb-NO", { day: "numeric", month: "short", timeZone: "UTC" });

export default async function MealPage({ searchParams }: { searchParams: Promise<{ uke?: string }> }) {
  const today = osloToday();
  const start = parseWeekParam((await searchParams).uke, today);
  const supabase = await createClient();
  const { familyId, meals, recipes, recent } = await loadMealWeek(supabase, start, today);
  const days = Array.from({ length: 7 }, (_, i) => {
    const date = addDays(start, i);
    return { date, wd: WD[i], num: Number(date.slice(8)), isToday: date === today };
  });
  const btn = "flex h-10 w-10 items-center justify-center rounded-xl border border-line bg-white text-sm hover:border-brand/40";

  return (
    <main className="page max-w-xl space-y-4 md:max-w-2xl">
      <header className="flex items-center justify-between gap-3">
        <div>
          <h1 className="h1 md:text-3xl">Middag</h1>
          <p className="text-sm text-muted">Uke {isoWeek(start)} · {short.format(new Date(`${start}T00:00:00Z`))} – {short.format(new Date(`${addDays(start, 6)}T00:00:00Z`))}</p>
        </div>
        <div className="flex items-center gap-2">
          <Link href={`/middag?uke=${addDays(start, -7)}`} className={btn} aria-label="Forrige uke">‹</Link>
          <Link href={`/middag?uke=${addDays(start, 7)}`} className={btn} aria-label="Neste uke">›</Link>
        </div>
      </header>
      <nav className="flex gap-4 text-sm font-semibold">
        <Link href="/middag/oppskrifter" className="text-brand">Oppskrifter ({recipes.length}) ›</Link>
        <Link href="/handleliste" className="text-brand">Handlelista ›</Link>
      </nav>
      {familyId ? (
        <MealWeek
          days={days}
          meals={Object.fromEntries([...meals].map(([d, m]) => [d, { title: m.title, recipe_id: m.recipe_id }]))}
          recipes={recipes.map((r) => ({ id: r.id, title: r.title, ingredients: r.ingredients }))}
          recent={recent}
        />
      ) : (
        <p className="card text-sm text-muted">Middagsplanen hører til familien. <Link href="/familie" className="font-semibold">Opprett familien først ›</Link></p>
      )}
    </main>
  );
}
