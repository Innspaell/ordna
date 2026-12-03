/**
 * Middagsplan og oppskrifter: porsjoner, ingredienser til handlelista og forslag. Rene funksjoner, testet i meals.test.ts.
 */

const NUM = /^(\d+)\/(\d+)|^(\d+(?:[.,]\d+)?)(?:\s+(\d+)\/(\d+))?/;

function fmt(n: number): string {
  const r = Math.round(n * 10) / 10;
  return Number.isInteger(r) ? String(r) : String(r).replace(".", ",");
}

/** «400 g kjøttdeig» × 1,5 → «600 g kjøttdeig». Linjer uten tall først endres ikke. */
export function scaleIngredient(line: string, factor: number): string {
  if (factor === 1) return line;
  const m = line.match(NUM);
  if (!m) return line;
  let value: number;
  if (m[1]) value = Number(m[1]) / Number(m[2]);
  else {
    value = Number(m[3].replace(",", "."));
    if (m[4]) value += Number(m[4]) / Number(m[5]);
  }
  return fmt(value * factor) + line.slice(m[0].length);
}

/** Tekst (én per linje) → ingredienslinjer. Overskrifter som «Saus:» hoppes over. */
export function ingredientLines(text: string): string[] {
  return text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l && !/:$/.test(l))
    .slice(0, 60);
}

const key = (s: string) => s.trim().toLowerCase();

/** Ingrediensene fra flere oppskrifter, uten doble linjer. */
export function weekIngredients(recipes: string[][]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const line of recipes.flat()) {
    if (seen.has(key(line))) continue;
    seen.add(key(line));
    out.push(line);
  }
  return out;
}

/** Navnet uten mengde og mål: «400 g kjøttdeig» → «kjøttdeig». */
export function itemName(line: string): string {
  return key(line.replace(NUM, "").replace(/^\s*(g|kg|dl|l|ml|cl|ss|ts|stk|pk|pakke|boks|bokser|fedd|neve|klype)\b\.?/i, ""));
}

/** Det som ikke allerede står på handlelista. */
export function missingFromList(lines: string[], onList: string[]): string[] {
  const have = new Set(onList.map(itemName));
  return lines.filter((l) => !have.has(itemName(l)));
}

export type MealSuggestion = { title: string; recipeId: string | null };

/** Forslag mens du skriver: oppskrifter og middager dere har hatt før. */
export function mealSuggestions(q: string, recipes: { id: string; title: string }[], recent: string[]): MealSuggestion[] {
  const needle = key(q);
  const byTitle = new Map(recipes.map((r) => [key(r.title), r.id]));
  const all: MealSuggestion[] = needle
    ? [...recipes.map((r) => ({ title: r.title, recipeId: r.id })), ...recent.map((t) => ({ title: t, recipeId: byTitle.get(key(t)) ?? null }))]
    : [...recent.map((t) => ({ title: t, recipeId: byTitle.get(key(t)) ?? null })), ...recipes.map((r) => ({ title: r.title, recipeId: r.id }))];
  const seen = new Set<string>();
  return all
    .filter((s) => (!needle || key(s.title).includes(needle)) && !seen.has(key(s.title)) && seen.add(key(s.title)))
    .slice(0, 8);
}
