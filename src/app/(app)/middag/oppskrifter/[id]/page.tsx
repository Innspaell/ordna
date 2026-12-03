import Link from "next/link";
import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { osloToday } from "@/lib/quick-add/parse";
import { RecipeEditor } from "@/components/RecipeEditor";

export const metadata = { title: "Oppskrift · Ordna" };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function RecipePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const today = osloToday();
  let recipe = { id: null as string | null, title: "", ingredients: [] as string[], servings: 4, instructions: "" };
  if (id !== "ny") {
    if (!UUID.test(id)) notFound();
    const supabase = await createClient();
    const { data } = await supabase.from("recipes").select("id, title, ingredients, servings, instructions").eq("id", id).maybeSingle();
    if (!data) notFound();
    recipe = { id: data.id, title: data.title, ingredients: data.ingredients ?? [], servings: data.servings, instructions: data.instructions ?? "" };
  }
  return (
    <main className="page max-w-xl space-y-4 md:max-w-2xl">
      <div>
        <Link href="/middag/oppskrifter" className="text-sm text-brand">‹ Oppskrifter</Link>
        <h1 className="h1 mt-1 md:text-3xl">{recipe.id ? recipe.title : "Ny oppskrift"}</h1>
      </div>
      <RecipeEditor key={recipe.id ?? "ny"} recipe={recipe} today={today} />
    </main>
  );
}
