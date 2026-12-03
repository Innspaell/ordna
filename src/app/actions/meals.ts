"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { isValidDate } from "@/lib/inbox";
import { ingredientLines, missingFromList } from "@/lib/meals";

export type MealResult<T = undefined> = { ok: true; data?: T } | { ok: false; message: string };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function family() {
  const supabase = await createClient();
  const { data } = await supabase.from("workspaces").select("id").eq("kind", "family").order("created_at").limit(1).maybeSingle();
  return data ? { supabase, familyId: data.id as string } : null;
}

const refresh = () => {
  revalidatePath("/middag", "layout");
  revalidatePath("/", "layout");
};

/** Middag på en dag. Tom tekst fjerner den. */
export async function setMeal(date: string, title: string, recipeId: string | null): Promise<MealResult> {
  if (!isValidDate(date)) return { ok: false, message: "Ugyldig dato." };
  if (recipeId && !UUID.test(recipeId)) return { ok: false, message: "Ukjent oppskrift." };
  const fam = await family();
  if (!fam) return { ok: false, message: "Middagsplanen hører til Familie. Opprett familien først." };
  const t = title.trim().slice(0, 200);
  if (!t) {
    await fam.supabase.from("meals").delete().eq("workspace_id", fam.familyId).eq("date", date);
    refresh();
    return { ok: true };
  }
  const { data: existing } = await fam.supabase.from("meals").select("id").eq("workspace_id", fam.familyId).eq("date", date).maybeSingle();
  const { error } = existing
    ? await fam.supabase.from("meals").update({ title: t, recipe_id: recipeId }).eq("id", existing.id)
    : await fam.supabase.from("meals").insert({ workspace_id: fam.familyId, date, title: t, recipe_id: recipeId });
  if (error) return { ok: false, message: "Kunne ikke lagre middagen." };
  refresh();
  return { ok: true };
}

export type RecipeInput = { title: string; ingredients: string; servings: number; instructions: string };

/** Lagre ny eller endret oppskrift. Gir id-en tilbake. */
export async function saveRecipe(id: string | null, input: RecipeInput): Promise<MealResult<string>> {
  const title = input.title.trim().slice(0, 200);
  if (!title) return { ok: false, message: "Oppskriften må ha et navn." };
  const servings = Math.min(30, Math.max(1, Math.round(Number(input.servings) || 4)));
  const row = { title, ingredients: ingredientLines(input.ingredients), servings, instructions: input.instructions.trim().slice(0, 10000) || null };
  const fam = await family();
  if (!fam) return { ok: false, message: "Oppskrifter hører til Familie. Opprett familien først." };
  if (id) {
    if (!UUID.test(id)) return { ok: false, message: "Ukjent oppskrift." };
    const { error } = await fam.supabase.from("recipes").update(row).eq("id", id);
    if (error) return { ok: false, message: "Kunne ikke lagre." };
    refresh();
    return { ok: true, data: id };
  }
  const { data, error } = await fam.supabase.from("recipes").insert({ ...row, workspace_id: fam.familyId }).select("id").single();
  if (error || !data) return { ok: false, message: "Kunne ikke lagre." };
  refresh();
  return { ok: true, data: data.id as string };
}

export async function deleteRecipe(id: string): Promise<MealResult> {
  if (!UUID.test(id)) return { ok: false, message: "Ukjent oppskrift." };
  const supabase = await createClient();
  const { error } = await supabase.from("recipes").delete().eq("id", id);
  if (error) return { ok: false, message: "Kunne ikke slette." };
  refresh();
  return { ok: true };
}

/** Legger ingrediensene på familiens handleliste. Det som allerede står der, hoppes over. */
export async function addIngredientsToList(lines: string[]): Promise<MealResult<{ added: number; skipped: number }>> {
  const clean = lines.map((l) => l.trim().slice(0, 200)).filter(Boolean).slice(0, 100);
  if (!clean.length) return { ok: false, message: "Velg noe å handle." };
  const fam = await family();
  if (!fam) return { ok: false, message: "Fant ikke familien." };
  const { data: list } = await fam.supabase.from("projects").select("id").eq("workspace_id", fam.familyId).eq("kind", "list").order("created_at").limit(1).maybeSingle();
  if (!list) return { ok: false, message: "Fant ikke handlelista." };
  const { data: onList } = await fam.supabase.from("items").select("title").eq("project_id", list.id).neq("status", "done").is("cleared_at", null);
  const add = missingFromList(clean, (onList ?? []).map((r) => r.title as string));
  if (add.length) {
    const { error } = await fam.supabase.from("items").insert(add.map((title) => ({ workspace_id: fam.familyId, project_id: list.id, kind: "task", title })));
    if (error) return { ok: false, message: "Kunne ikke legge på handlelista." };
  }
  revalidatePath("/handleliste");
  return { ok: true, data: { added: add.length, skipped: clean.length - add.length } };
}
