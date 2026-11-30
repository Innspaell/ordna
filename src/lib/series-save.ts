import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { occurrences, type SeriesRule } from "./recurrence";
import { seriesRows, type SeriesTemplate } from "./series-rows";

/**
 * Lager en serie og alle gangene i den med en gang. `skip` er datoer som allerede finnes
 * (når en eksisterende ting gjøres om til en serie). Personene legges på hver gang.
 */
export async function saveSeries(
  supabase: SupabaseClient,
  template: SeriesTemplate,
  rule: SeriesRule,
  people: string[],
  opts: { skip?: string[]; existingId?: string } = {},
): Promise<{ ok: true; seriesId: string; ids: string[] } | { ok: false; message: string }> {
  // Raden får området fra prosjektet (databasen setter det), så serien må ligge der også
  if (template.project_id) {
    const { data: p } = await supabase.from("projects").select("workspace_id").eq("id", template.project_id).maybeSingle();
    if (!p) return { ok: false, message: "Fant ikke prosjektet." };
    template = { ...template, workspace_id: p.workspace_id as string };
  }
  const { data: series, error } = await supabase
    .from("item_series")
    .insert({ workspace_id: template.workspace_id, freq: rule.freq, weekdays: rule.freq === "weekly" ? rule.weekdays : null, starts_on: rule.starts_on, until_date: rule.until_date })
    .select("id")
    .single();
  if (error || !series) return { ok: false, message: /until_range/.test(error?.message ?? "") ? "Sluttdatoen kan være høyst to år frem." : "Kunne ikke lagre gjentakelsen." };

  const created: string[] = [];
  const rollback = async () => {
    for (let i = 0; i < created.length; i += 200) await supabase.from("items").delete().in("id", created.slice(i, i + 200));
    await supabase.from("item_series").delete().eq("id", series.id);
  };
  const skip = new Set(opts.skip ?? []);
  const dates = occurrences(rule).filter((d) => !skip.has(d));
  const rows = seriesRows(template, dates, series.id);
  for (let i = 0; i < rows.length; i += 200) {
    const { data, error: e } = await supabase.from("items").insert(rows.slice(i, i + 200)).select("id, series_id");
    created.push(...(data ?? []).map((r) => r.id as string));
    // Hver rad må faktisk være koblet til serien
    if (e || (data ?? []).some((r) => r.series_id !== series.id)) {
      await rollback();
      return { ok: false, message: "Kunne ikke lagre gjentakelsen." };
    }
  }
  if (people.length && created.length) {
    const links = created.flatMap((id) => people.map((p) => ({ item_id: id, profile_id: p })));
    for (let i = 0; i < links.length; i += 500) {
      const { error: pe } = await supabase.from("item_people").insert(links.slice(i, i + 500));
      if (pe) {
        await rollback();
        return { ok: false, message: /ikke med/.test(pe.message) ? "En av personene er ikke med i dette området." : "Kunne ikke lagre hvem." };
      }
    }
  }
  const ids = opts.existingId ? [opts.existingId, ...created] : created;
  return { ok: true, seriesId: series.id, ids };
}
