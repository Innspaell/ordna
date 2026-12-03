/** Andres jobb og private avtaler i familiens kalender: bare hvem og når (fra family_busy i databasen). */
import type { Person } from "./people";
import type { WeekItem } from "./week";

export type BusyRow = { profile_id: string; starts_at: string; ends_at: string | null; all_day: boolean; kind: string };
export type BusyKind = "work" | "private";

export const busyLabel = (kind: string) => (kind === "work" ? "Jobb" : "Opptatt");

/** Til avtaler for kalender og I dag. Personer som ikke er i familien hoppes over. */
export function busyToItems(rows: BusyRow[], people: Person[]): (WeekItem & { busy: BusyKind })[] {
  return rows.flatMap((r, i) => {
    const p = people.find((x) => x.key === r.profile_id);
    if (!p) return [];
    const busy: BusyKind = r.kind === "work" ? "work" : "private";
    return [{
      id: `busy-${r.profile_id}-${r.starts_at}-${i}`,
      kind: "appointment" as const,
      title: busyLabel(busy),
      status: "ready",
      due_date: null,
      focus_date: null,
      starts_at: r.starts_at,
      ends_at: r.ends_at,
      all_day: r.all_day,
      project_id: null,
      project_name: null,
      person_name: p.name,
      person_keys: [p.key],
      person_tags: [{ key: p.key, name: p.name, color: p.color, initial: p.initial }],
      busy,
    }];
  });
}
