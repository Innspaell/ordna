import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { addDays } from "./week";

export type Recipe = { id: string; title: string; ingredients: string[]; servings: number; instructions: string | null };
export type Meal = { date: string; title: string; recipe_id: string | null };

/** Middager i et tidsrom (dato → middag). Tomt kart uten familie. */
export async function loadMeals(supabase: SupabaseClient, from: string, to: string): Promise<Map<string, Meal>> {
  const { data } = await supabase.from("meals").select("date, title, recipe_id").gte("date", from).lte("date", to);
  return new Map(((data ?? []) as Meal[]).map((m) => [m.date, m]));
}

/** Alt til ukeplanen: middagene, oppskriftene og det dere har hatt de siste 90 dagene. */
export async function loadMealWeek(supabase: SupabaseClient, start: string, today: string) {
  const end = addDays(start, 6);
  const [{ data: fam }, meals, { data: recipes }, { data: recent }] = await Promise.all([
    supabase.from("workspaces").select("id").eq("kind", "family").order("created_at").limit(1).maybeSingle(),
    loadMeals(supabase, start, end),
    supabase.from("recipes").select("id, title, ingredients, servings, instructions").order("title"),
    supabase.from("meals").select("title, date").gte("date", addDays(today, -90)).lt("date", start).order("date", { ascending: false }).limit(200),
  ]);
  const recentTitles = [...new Set(((recent ?? []) as { title: string }[]).map((r) => r.title))];
  return { familyId: (fam?.id as string | undefined) ?? null, meals, recipes: (recipes ?? []) as Recipe[], recent: recentTitles };
}
