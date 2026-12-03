"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { isValidDate } from "@/lib/inbox";
import { occurrences, type Freq, type SeriesRule } from "@/lib/recurrence";
import { saveSeries } from "@/lib/series-save";
import { seriesRows, templateOf } from "@/lib/series-rows";
import { osloParts } from "@/lib/item-edit";

type Result = { ok: true; count?: number } | { ok: false; message: string };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const FREQS: Freq[] = ["daily", "weekly", "monthly", "yearly"];
const ITEM_COLS = "id, workspace_id, project_id, parent_id, kind, title, notes, location, starts_at, ends_at, all_day, due_date, pick_context, is_pickable, remind_minutes, series_id, occurrence_date, item_people(profile_id)";
type ItemRow = Parameters<typeof templateOf>[0] & { id: string; series_id: string | null; occurrence_date: string | null; item_people: { profile_id: string }[] | null };

/** Gjør en oppgave eller avtale om til en serie. Denne blir første gang; resten legges inn med en gang. */
export async function makeRecurring(itemId: string, input: { freq: Freq; weekdays?: number[]; until?: string | null }): Promise<Result> {
  if (!UUID.test(itemId) || !FREQS.includes(input.freq)) return { ok: false, message: "Ukjent gjentakelse." };
  const until = input.until || null;
  if (!until && input.freq !== "yearly") return { ok: false, message: "Velg til og med når." };
  if (until && !isValidDate(until)) return { ok: false, message: "Ugyldig dato." };
  const weekdays = input.freq === "weekly" ? [...new Set(input.weekdays ?? [])].filter((d) => d >= 1 && d <= 7).sort() : null;
  if (input.freq === "weekly" && !weekdays?.length) return { ok: false, message: "Velg minst én dag." };

  const supabase = await createClient();
  const { data: item } = await supabase.from("items").select(ITEM_COLS).eq("id", itemId).in("kind", ["task", "appointment"]).maybeSingle();
  if (!item) return { ok: false, message: "Fant ikke elementet." };
  if (item.series_id) return { ok: false, message: "Denne gjentas allerede." };
  const date = item.kind === "task" ? (item.due_date as string | null) : item.starts_at ? osloParts(item.starts_at as string).date : null;
  if (!date) return { ok: false, message: "Sett en frist først." };
  if (until && until < date) return { ok: false, message: "Til og med må være etter første gang." };

  const rule: SeriesRule = { freq: input.freq, weekdays, starts_on: date, until_date: until };
  const people = ((item.item_people ?? []) as { profile_id: string }[]).map((p) => p.profile_id);
  const res = await saveSeries(supabase, templateOf(item as unknown as ItemRow), rule, people, { skip: occurrences(rule).filter((d) => d <= date), existingId: itemId });
  if (!res.ok) return res;
  const { data: linked, error: linkErr } = await supabase.from("items").update({ series_id: res.seriesId, occurrence_date: date }).eq("id", itemId).select("series_id");
  if (linkErr || linked?.[0]?.series_id !== res.seriesId) {
    const others = res.ids.filter((id) => id !== itemId);
    for (let i = 0; i < others.length; i += 200) await supabase.from("items").delete().in("id", others.slice(i, i + 200));
    await supabase.from("item_series").delete().eq("id", res.seriesId);
    return { ok: false, message: "Kunne ikke lagre gjentakelsen." };
  }
  revalidatePath("/", "layout");
  return { ok: true, count: res.ids.length };
}

/** Endre «til og med»: kortere sletter de senere gangene som ikke er gjort, lengre legger inn nye. */
export async function setSeriesUntil(itemId: string, until: string | null): Promise<Result> {
  if (!UUID.test(itemId) || (until && !isValidDate(until))) return { ok: false, message: "Ugyldig dato." };
  const supabase = await createClient();
  const { data: item } = await supabase.from("items").select("series_id").eq("id", itemId).maybeSingle();
  if (!item?.series_id) return { ok: false, message: "Denne gjentas ikke." };
  const { data: series } = await supabase.from("item_series").select("id, freq, weekdays, starts_on, until_date").eq("id", item.series_id).single();
  if (!series) return { ok: false, message: "Fant ikke serien." };
  if (!until && series.freq !== "yearly") return { ok: false, message: "Velg til og med når." };

  // Sjekk sluttdatoen mot reglene før noe endres
  if (until && (until < series.starts_on || until > `${Number(series.starts_on.slice(0, 4)) + 2}${series.starts_on.slice(4)}`)) {
    return { ok: false, message: "Til og med må være etter start og høyst to år frem." };
  }
  const { data: lastRow } = await supabase.from("items").select(ITEM_COLS).eq("series_id", series.id).order("occurrence_date", { ascending: false }).limit(1).maybeSingle();
  const last = lastRow as unknown as ItemRow | null;
  const lastDate = last?.occurrence_date ?? series.starts_on;

  if (until && until < lastDate) {
    // Kortere: slett de senere gangene som ikke er gjort
    const { error: de } = await supabase.from("items").delete().eq("series_id", series.id).gt("occurrence_date", until).neq("status", "done");
    if (de) return { ok: false, message: "Kunne ikke korte ned serien." };
  } else if (last) {
    // Lengre: legg inn de nye gangene først, så serien ikke får en sluttdato den ikke har rader for
    const dates = occurrences({ ...series, until_date: until } as SeriesRule).filter((d) => d > lastDate);
    if (dates.length) {
      const { data: added, error: e } = await supabase.from("items").insert(seriesRows(templateOf(last), dates, series.id)).select("id");
      if (e) return { ok: false, message: "Kunne ikke legge inn de nye gangene." };
      const addedIds = (added ?? []).map((a) => a.id as string);
      const people = (last.item_people ?? []).map((p) => p.profile_id);
      const links = addedIds.flatMap((id) => people.map((p) => ({ item_id: id, profile_id: p })));
      const { error: pe } = links.length ? await supabase.from("item_people").insert(links) : { error: null };
      if (pe) {
        await supabase.from("items").delete().in("id", addedIds);
        return { ok: false, message: "Kunne ikke legge på personene. Ingenting er endret." };
      }
    }
  }
  const { error } = await supabase.from("item_series").update({ until_date: until }).eq("id", series.id);
  if (error) return { ok: false, message: "Kunne ikke lagre til og med." };
  revalidatePath("/", "layout");
  return { ok: true };
}

