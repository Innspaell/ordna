import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { osloToday } from "@/lib/quick-add/parse";
import { buildPersonRows } from "@/lib/week";
import { loadFamilyView } from "@/lib/family-view";
import { loadCalendarRange } from "@/lib/calendar-load";
import { PersonFilter, RowsToggle } from "@/components/PersonFilter";
import { calendarHref, calendarRange, calendarTitle, parseCalendarParams, shiftDate, VIEW_LABEL, type CalendarView } from "@/lib/calendar";
import { WeekDays, WeekGrid } from "@/components/WeekView";
import { DayList, MonthGrid } from "@/components/CalendarViews";

export const metadata = { title: "Kalender · Ordna" };


export default async function CalendarPage({ searchParams }: { searchParams: Promise<{ vis?: string; dato?: string }> }) {
  const today = osloToday();
  const { view, date } = parseCalendarParams(await searchParams, today);
  const { start, length } = calendarRange(view, date);
  const supabase = await createClient();
  const fv = await loadFamilyView(supabase);
  const range = await loadCalendarRange(supabase, fv, start, length, today);
  const todayInRange = range.todayInRange;
  const byPerson = fv.enabled && fv.rows === "person";
  const gridView = byPerson ? { days: range.days, rows: buildPersonRows(range.days, fv.people.filter((p) => fv.selection.includes(p.key))) } : range;
  const { title, sub } = calendarTitle(view, date);

  const btn = "flex h-10 items-center justify-center rounded-xl border border-line bg-white px-3 text-sm hover:border-brand/40";
  const isCurrent = view === "day" ? date === today : todayInRange && (view === "week" || date.slice(0, 7) === today.slice(0, 7));

  return (
    <main className="page space-y-4">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="h1 md:text-3xl">{title}</h1>
          <p className="text-sm text-muted">{sub}</p>
        </div>
        <div className="flex items-center gap-2">
          <Link href={calendarHref(view, shiftDate(view, date, -1))} className={`${btn} w-10`} aria-label="Forrige">‹</Link>
          {!isCurrent && <Link href={calendarHref(view, today)} className={btn}>I dag</Link>}
          <Link href={calendarHref(view, shiftDate(view, date, 1))} className={`${btn} w-10`} aria-label="Neste">›</Link>
        </div>
      </header>

      <div className="flex flex-wrap items-center gap-2">
      <nav className="flex flex-1 gap-1 rounded-xl bg-[#e9edf1] p-1 md:flex-none" aria-label="Velg visning">
        {(["day", "week", "month"] as CalendarView[]).map((v) => (
          <Link
            key={v}
            href={calendarHref(v, date)}
            aria-current={v === view ? "page" : undefined}
            className={`flex-1 rounded-lg px-5 py-1.5 text-center text-sm ${v === view ? "bg-white font-semibold text-brand shadow-sm" : "text-muted"}`}
          >
            {VIEW_LABEL[v]}
          </Link>
        ))}
      </nav>
      {fv.enabled && view === "week" && <RowsToggle rows={fv.rows} />}
      </div>
      {fv.enabled && <PersonFilter people={fv.people} selection={fv.selection} />}

      {view === "day" && <DayList day={range.days[0]} />}
      {view === "week" && (
        <>
          <WeekDays view={range} />
          <WeekGrid view={gridView} byPerson={byPerson} />
        </>
      )}
      {view === "month" && <MonthGrid days={range.days} shown={date} />}
    </main>
  );
}
