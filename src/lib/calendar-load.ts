import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { osloDayRange } from "./today";
import { addDays, buildRange, type WeekItem } from "./week";
import { loadMeals } from "./meals-load";
import { driveOf, isMyWork, joinNames, loadBusy, PERSON_COLS, personOf, visible, type FamilyView, type PersonFields } from "./family-view";

const COLS = `id, kind, title, status, due_date, focus_date, starts_at, ends_at, all_day, project_id, series_id, location, driver_profile_id, pickup_profile_id, projects(name), ${PERSON_COLS}`;
type Row = Omit<WeekItem, "project_name" | "person_name"> & PersonFields & { projects: { name: string } | null; driver_profile_id: string | null; pickup_profile_id: string | null };

/** Alt i kalenderen for et tidsrom: avtaler, frister, fokus, forfalt (når i dag er med) og andres opptatt-tid. */
export async function loadCalendarRange(supabase: SupabaseClient, fv: FamilyView, start: string, length: number, today: string) {
  const end = addDays(start, length - 1);
  const from = osloDayRange(start).from;
  const to = osloDayRange(end).to;
  const todayInRange = today >= start && today <= end;
  const [appts, due, focus, overdue, busy, meals] = await Promise.all([
    // Også avtaler som startet før og fortsatt varer
    supabase.from("items").select(COLS).eq("kind", "appointment").lt("starts_at", to).or(`starts_at.gte.${from},ends_at.gt.${from}`),
    supabase.from("items").select(COLS).eq("kind", "task").gte("due_date", start).lte("due_date", end).not("status", "in", "(done,cancelled)"),
    supabase.from("items").select(COLS).eq("kind", "task").gte("focus_date", start).lte("focus_date", end).not("status", "in", "(done,cancelled)"),
    todayInRange
      ? supabase.from("items").select(COLS).eq("kind", "task").lt("due_date", start).not("status", "in", "(done,cancelled)")
      : Promise.resolve({ data: [] as unknown[] }),
    // Andres jobb og private avtaler: bare tidspunkt
    loadBusy(supabase, fv, from, to),
    loadMeals(supabase, start, end),
  ]);
  const rows = [...(appts.data ?? []), ...(due.data ?? []), ...(focus.data ?? []), ...(overdue.data ?? [])] as unknown as Row[];
  const items: WeekItem[] = [
    ...new Map(
      rows
        .filter((r) => visible(r, fv))
        .map((r) => {
          const { keys, tags } = personOf(r, fv);
          return [r.id, { ...r, project_name: r.projects?.name ?? null, person_name: joinNames(tags), person_keys: keys, person_tags: tags, is_work: isMyWork(r), drive: driveOf(r, fv) }];
        }),
    ).values(),
    ...busy,
  ];
  const range = buildRange(items, start, length, today);
  return { ...range, days: range.days.map((d) => ({ ...d, meal: meals.get(d.date)?.title ?? null })), todayInRange };
}
