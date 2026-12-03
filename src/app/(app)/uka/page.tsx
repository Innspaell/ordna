import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { osloToday } from "@/lib/quick-add/parse";
import { buildPersonRows, weekStart } from "@/lib/week";
import { loadFamilyView } from "@/lib/family-view";
import { loadCalendarRange } from "@/lib/calendar-load";
import { calendarHref, calendarTitle } from "@/lib/calendar";
import { nextWeekStart } from "@/lib/weekly";
import { PersonFilter } from "@/components/PersonFilter";
import { WeekDays, WeekGrid } from "@/components/WeekView";

export const metadata = { title: "Uka som kommer · Ordna" };

/** Kort oversikt over uka: på søndag neste uke, ellers denne. Varselet på søndag kl 18 lenker hit. */
export default async function WeekOverview() {
  const today = osloToday();
  const sunday = new Date(`${today}T00:00:00Z`).getUTCDay() === 0;
  const start = sunday ? nextWeekStart(today) : weekStart(today);
  const supabase = await createClient();
  const fv = await loadFamilyView(supabase);
  const [range, inbox] = await Promise.all([
    loadCalendarRange(supabase, fv, start, 7, today),
    supabase.from("items").select("id", { count: "exact", head: true }).eq("in_inbox", true).not("status", "in", "(done,cancelled)"),
  ]);
  const entries = range.days.flatMap((d) => d.entries);
  const appts = entries.filter((e) => e.tone === "appt" && !e.busy && !e.cancelled).length;
  const due = entries.filter((e) => e.tone === "due" || e.tone === "overdue").length;
  const free = range.days.filter((d) => d.entries.length === 0).map((d) => d.wd.toLowerCase());
  const perPerson = fv.people
    .filter((p) => fv.selection.includes(p.key))
    .map((p) => ({ ...p, count: entries.filter((e) => e.personKeys?.includes(p.key) && !e.busy).length }))
    .filter((p) => p.count > 0);
  const { sub } = calendarTitle("week", start);

  return (
    <main className="page space-y-4">
      <div>
        <Link href="/" className="text-sm text-brand">‹ I dag</Link>
        <h1 className="h1 mt-1 md:text-3xl">{sunday ? "Uka som kommer" : "Denne uka"}</h1>
        <p className="text-sm text-muted">{sub}</p>
      </div>

      <section className="card space-y-2 py-3">
        <p className="text-[15px]">
          <b>{appts}</b> {appts === 1 ? "avtale" : "avtaler"} og <b>{due}</b> {due === 1 ? "frist" : "frister"}.
          {free.length > 0 && <> Ledig: {free.join(", ")}.</>}
        </p>
        {perPerson.length > 0 && (
          <div className="flex flex-wrap gap-x-3 gap-y-1 text-sm text-muted">
            {perPerson.map((p) => (
              <span key={p.key} className="flex items-center gap-1.5">
                <span className="inline-block h-2.5 w-2.5 rounded-full" style={{ background: p.color }} />
                {p.name} {p.count}
              </span>
            ))}
          </div>
        )}
        {(inbox.count ?? 0) > 0 && (
          <Link href="/innboks" className="block text-sm font-semibold text-brand">
            {inbox.count} i innboksen venter på sortering ›
          </Link>
        )}
      </section>

      {fv.enabled && <PersonFilter people={fv.people} selection={fv.selection} />}
      <WeekDays view={range} />
      <WeekGrid view={fv.enabled && fv.rows === "person" ? { days: range.days, rows: buildPersonRows(range.days, fv.people.filter((p) => fv.selection.includes(p.key))) } : range} byPerson={fv.enabled && fv.rows === "person"} />
      <Link href={calendarHref("week", start)} className="block text-center text-sm font-semibold text-brand">Åpne uka i kalenderen ›</Link>
    </main>
  );
}
