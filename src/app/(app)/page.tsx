import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { APP_NAME } from "@/lib/app-info";
import { osloToday } from "@/lib/quick-add/parse";
import { buildToday, osloDayRange, type DayItem } from "@/lib/today";
import { addDays, weekStart } from "@/lib/week";
import { osloParts } from "@/lib/item-edit";
import { TodayView } from "@/components/TodayView";
import { WeekStrip, type StripDay } from "@/components/WeekStrip";
import { PersonFilter } from "@/components/PersonFilter";
import { isMyWork, joinNames, loadBusy, loadFamilyView, myFocus, PERSON_COLS, personOf, visible, type FamilyView, type PersonFields } from "@/lib/family-view";
import { BoardPreview } from "@/components/Board";
import { loadBoard } from "@/lib/board-load";

const longDate = new Intl.DateTimeFormat("nb-NO", { timeZone: "Europe/Oslo", weekday: "long", day: "numeric", month: "long" });
const COLS = `id, kind, title, status, due_date, focus_date, starts_at, ends_at, all_day, project_id, series_id, projects(name), ${PERSON_COLS}`;
const WD = ["M", "T", "O", "T", "F", "L", "S"];

type Row = Omit<DayItem, "project" | "projectId" | "person"> & PersonFields & { project_id: string | null; series_id: string | null; projects: { name: string } | null };
const toItem = (r: Row, fv: FamilyView): DayItem => {
  const { tags } = personOf(r, fv);
  return { ...r, project: r.projects?.name ?? null, projectId: r.project_id, person: joinNames(tags), personTags: tags, repeats: !!r.series_id, work: isMyWork(r) };
};

export default async function Home() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const today = osloToday();
  const { from, to } = osloDayRange(today);
  const wStart = weekStart(today);
  const wEnd = addDays(wStart, 6);

  // Trygt å kalle hver gang: lager oppsettet bare første gang
  const { data: profileId } = await supabase.rpc("ensure_my_setup");
  const fv = await loadFamilyView(supabase);
  const [profile, appts, dueTasks, focusTasks, inbox, pick, weekAppts, weekDue, busyToday, busyWeek, board] = await Promise.all([
    supabase.from("profiles").select("display_name, managed_by_profile_id").eq("id", profileId).single(),
    supabase.from("items").select(COLS).eq("kind", "appointment").gte("starts_at", from).lt("starts_at", to),
    supabase.from("items").select(COLS).eq("kind", "task").lte("due_date", today).not("status", "in", "(done,cancelled)"),
    supabase.from("items").select(COLS).eq("kind", "task").eq("focus_date", today).not("status", "in", "(done,cancelled)"),
    supabase.from("items").select("id", { count: "exact", head: true }).eq("in_inbox", true).not("status", "in", "(done,cancelled)"),
    supabase.from("items").select("id", { count: "exact", head: true }).eq("kind", "task").eq("is_pickable", true).not("status", "in", "(done,cancelled)"),
    supabase.from("items").select(`starts_at, ${PERSON_COLS}`).eq("kind", "appointment").gte("starts_at", osloDayRange(wStart).from).lt("starts_at", osloDayRange(wEnd).to),
    supabase.from("items").select(`due_date, ${PERSON_COLS}`).eq("kind", "task").gte("due_date", wStart).lte("due_date", wEnd).not("status", "in", "(done,cancelled)"),
    loadBusy(supabase, fv, from, to),
    loadBusy(supabase, fv, osloDayRange(wStart).from, osloDayRange(wEnd).to),
    loadBoard(supabase, today, 4),
  ]);

  // Fokus er alltid ditt eget; resten følger personvelgeren
  const focusRows = ((focusTasks.data ?? []) as unknown as Row[]).filter((r) => myFocus(r, fv));
  const otherRows = ([...(appts.data ?? []), ...(dueTasks.data ?? [])] as unknown as Row[]).filter((r) => visible(r, fv) && !focusRows.some((f) => f.id === r.id))
    // Andres fokus skal ikke havne i ditt Fokus
    .map((r) => (r.focus_date === today ? { ...r, focus_date: null } : r));
  const busyItems: DayItem[] = busyToday.map((b: Awaited<ReturnType<typeof loadBusy>>[number]) => ({ ...b, status: "ready" as const, project: null, person: b.person_name ?? null, personTags: b.person_tags, busy: b.busy }));
  const unique = [...new Map([...otherRows, ...focusRows].map((r) => [r.id, toItem(r, fv)])).values(), ...busyItems];
  const view = buildToday(unique, today);
  const name = profile.data?.display_name;
  const child = !!profile.data?.managed_by_profile_id;

  const busy = new Set<string>([
    ...((weekAppts.data ?? []) as unknown as (PersonFields & { starts_at: string })[]).filter((a) => visible(a, fv)).map((a) => osloParts(a.starts_at).date),
    ...((weekDue.data ?? []) as unknown as (PersonFields & { due_date: string })[]).filter((t) => visible(t, fv)).map((t) => t.due_date),
    ...busyWeek.map((b: Awaited<ReturnType<typeof loadBusy>>[number]) => osloParts(b.starts_at!).date),
  ]);
  const strip: StripDay[] = Array.from({ length: 7 }, (_, i) => {
    const date = addDays(wStart, i);
    return { date, wd: WD[i], num: Number(date.slice(8)), isToday: date === today, busy: busy.has(date) };
  });

  return (
    <main className="page space-y-4">
      <header className="flex items-start justify-between">
        <div>
          <div className="text-xs font-bold tracking-[0.08em] text-brand md:hidden">{APP_NAME.toUpperCase()}</div>
          <h1 className="h1 mt-1 first-letter:uppercase md:text-3xl">{longDate.format(new Date())}</h1>
          {name && <p className="text-sm text-muted">Hei, {name}</p>}
        </div>
        <form action="/auth/logout" method="post" className="md:hidden">
          <button className="text-sm text-muted hover:text-ink">Logg ut</button>
        </form>
      </header>

      <div className="space-y-4 md:grid md:grid-cols-[minmax(0,1fr)_280px] md:gap-6 md:space-y-0">
        <div className="space-y-4">
          {fv.enabled && <PersonFilter people={fv.people} selection={fv.selection} />}
          <WeekStrip days={strip} />
          <TodayView view={fv.workEnabled ? view : { ...view, focus: [] }} today={today} />
          {board && <BoardPreview posts={board.posts} />}
        </div>
        <aside className="space-y-4">
          {child ? (
            <div className="grid grid-cols-2 gap-3">
              <Link href="/tavle" className="card block py-3 font-semibold hover:border-brand/40">Tavla ›</Link>
              <Link href="/familie" className="card block py-3 font-semibold hover:border-brand/40">Familie ›</Link>
            </div>
          ) : (
          <>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-1">
            <Link href="/innboks" className="card block hover:border-brand/40">
              <div className="text-2xl font-bold tabular-nums">{inbox.count ?? 0}</div>
              <div className="text-sm text-muted">i innboksen</div>
            </Link>
            {fv.workEnabled ? (
              <Link href="/plukk" className="card block hover:border-brand/40">
                <div className="text-lg font-bold">Min arbeidsdag ›</div>
                <div className="text-sm text-muted">fokus og {pick.count ?? 0} på plukklisten</div>
              </Link>
            ) : (
              <Link href="/tavle" className="card block hover:border-brand/40">
                <div className="text-2xl font-bold">Tavla</div>
                <div className="text-sm text-muted">beskjeder og info</div>
              </Link>
            )}
          </div>
          <div className="grid grid-cols-2 gap-3 md:hidden">
            <Link href="/handleliste" className="card block py-3 text-sm font-semibold hover:border-brand/40">Handleliste ›</Link>
            <Link href="/familie" className="card block py-3 text-sm font-semibold hover:border-brand/40">Familie ›</Link>
          </div>
          <div className="flex justify-center gap-4 text-sm text-muted md:hidden">
            <Link href="/snarvei" className="hover:text-brand">Ordna på iPhone</Link>
            <Link href="/bruk" className="hover:text-brand">Bruk</Link>
          </div>
          </>
          )}
        </aside>
      </div>
    </main>
  );
}
