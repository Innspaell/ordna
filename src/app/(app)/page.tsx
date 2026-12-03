import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { APP_NAME } from "@/lib/app-info";
import { osloToday } from "@/lib/quick-add/parse";
import { buildToday, osloDayRange, type DayItem } from "@/lib/today";
import { TodayView } from "@/components/TodayView";
import { PersonFilter } from "@/components/PersonFilter";
import { driveOf, isMyWork, joinNames, loadBusy, loadFamilyView, myFocus, PERSON_COLS, personOf, visible, type FamilyView, type PersonFields } from "@/lib/family-view";
import { BoardPreview } from "@/components/Board";
import { loadBoard } from "@/lib/board-load";

const longDate = new Intl.DateTimeFormat("nb-NO", { timeZone: "Europe/Oslo", weekday: "long", day: "numeric", month: "long" });
const COLS = `id, kind, title, status, due_date, focus_date, starts_at, ends_at, all_day, project_id, series_id, location, driver_profile_id, pickup_profile_id, projects(name), ${PERSON_COLS}`;

type Row = Omit<DayItem, "project" | "projectId" | "person"> & PersonFields & { project_id: string | null; series_id: string | null; projects: { name: string } | null; driver_profile_id: string | null; pickup_profile_id: string | null };
const toItem = (r: Row, fv: FamilyView): DayItem => {
  const { tags } = personOf(r, fv);
  return { ...r, project: r.projects?.name ?? null, projectId: r.project_id, person: joinNames(tags), personTags: tags, repeats: !!r.series_id, work: isMyWork(r), drive: driveOf(r, fv) };
};

export default async function Home() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const today = osloToday();
  const { from, to } = osloDayRange(today);

  // Trygt å kalle hver gang: lager oppsettet bare første gang
  const { data: profileId } = await supabase.rpc("ensure_my_setup");
  const fv = await loadFamilyView(supabase);
  const [profile, appts, dueTasks, focusTasks, inbox, pick, busyToday, board, dinner] = await Promise.all([
    supabase.from("profiles").select("display_name, managed_by_profile_id").eq("id", profileId).single(),
    // Også avtaler som startet før i dag og fortsatt varer
    supabase.from("items").select(COLS).eq("kind", "appointment").lt("starts_at", to).or(`starts_at.gte.${from},ends_at.gt.${from}`),
    supabase.from("items").select(COLS).eq("kind", "task").lte("due_date", today).not("status", "in", "(done,cancelled)"),
    supabase.from("items").select(COLS).eq("kind", "task").eq("focus_date", today).not("status", "in", "(done,cancelled)"),
    supabase.from("items").select("id", { count: "exact", head: true }).eq("in_inbox", true).not("status", "in", "(done,cancelled)"),
    supabase.from("items").select("id", { count: "exact", head: true }).eq("kind", "task").eq("is_pickable", true).not("status", "in", "(done,cancelled)"),
    loadBusy(supabase, fv, from, to),
    loadBoard(supabase, today, 4, ["message", "image"]),
    supabase.from("meals").select("title").eq("date", today).maybeSingle(),
  ]);

  // Fokus er alltid ditt eget; resten følger personvelgeren
  const focusRows = ((focusTasks.data ?? []) as unknown as Row[]).filter((r) => myFocus(r, fv));
  const otherRows = ([...(appts.data ?? []), ...(dueTasks.data ?? [])] as unknown as Row[]).filter((r) => visible(r, fv) && !focusRows.some((f) => f.id === r.id))
    // Andres fokus skal ikke havne i ditt Fokus
    .map((r) => (r.focus_date === today ? { ...r, focus_date: null } : r));
  const busyItems: DayItem[] = busyToday.map((b: Awaited<ReturnType<typeof loadBusy>>[number]) => ({ ...b, status: "ready" as const, project: null, person: b.person_name ?? null, personTags: b.person_tags, busy: b.busy }));
  const unique = [...new Map([...otherRows, ...focusRows].map((r) => [r.id, toItem(r, fv)])).values(), ...busyItems];
  const view = buildToday(unique, today);
  const name = profile.data?.display_name ?? "";
  const child = !!profile.data?.managed_by_profile_id;
  const me = fv.people.find((p) => p.me);

  return (
    <main className="page space-y-4">
      <header className="flex items-start justify-between gap-3">
        <div>
          <div className="text-xs font-bold tracking-[0.08em] text-brand md:hidden">{APP_NAME.toUpperCase()}</div>
          <h1 className="h1 mt-0.5 text-[26px] first-letter:uppercase md:text-3xl">{longDate.format(new Date())}</h1>
        </div>
        {/* Mobil: din runde merkelapp åpner Familie (farge, medlemmer, logg ut) */}
        <Link
          href="/familie"
          aria-label="Familie og innstillinger"
          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-base font-bold text-white md:hidden"
          style={{ background: me?.color ?? "#2f6f5e" }}
        >
          {me?.initial ?? name.charAt(0).toUpperCase()}
        </Link>
      </header>

      <div className="space-y-4 md:grid md:grid-cols-[minmax(0,1fr)_280px] md:gap-6 md:space-y-0">
        <div className="space-y-4">
          {fv.enabled && <PersonFilter people={fv.people} selection={fv.selection} />}
          <TodayView view={fv.workEnabled ? view : { ...view, focus: [] }} today={today} dinner={fv.enabled ? ((dinner.data?.title as string | undefined) ?? "") : null} />
          {new Date(`${today}T00:00:00Z`).getUTCDay() === 0 && (
            <Link href="/uka" className="flex items-center justify-between rounded-[10px] border border-brand/30 bg-brand-soft px-3 py-3">
              <span className="font-semibold text-[#1f4f43]">Uka som kommer</span>
              <span className="text-sm text-[#1f4f43]">Se oversikten ›</span>
            </Link>
          )}
          {fv.workEnabled && !child && (
            <Link href="/plukk" className="flex items-center justify-between rounded-[10px] border border-line bg-white px-3 py-3 md:hidden">
              <span className="font-semibold">Min arbeidsdag</span>
              <span className="text-sm text-muted">fokus og {pick.count ?? 0} på plukklisten ›</span>
            </Link>
          )}
          {board && <BoardPreview posts={board.posts} today={today} />}
        </div>
        <aside className="hidden space-y-3 md:block">
          <Link href="/innboks" className="card block hover:border-brand/40">
            <div className="text-2xl font-bold tabular-nums">{inbox.count ?? 0}</div>
            <div className="text-sm text-muted">i innboksen</div>
          </Link>
          {fv.workEnabled && !child && (
            <Link href="/plukk" className="card block hover:border-brand/40">
              <div className="text-lg font-bold">Min arbeidsdag ›</div>
              <div className="text-sm text-muted">fokus og {pick.count ?? 0} på plukklisten</div>
            </Link>
          )}
        </aside>
      </div>
    </main>
  );
}
