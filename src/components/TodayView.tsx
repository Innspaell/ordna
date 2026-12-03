"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { setTaskDone } from "@/app/actions/projects";
import { formatDate } from "@/lib/format";
import type { DayAppointment, DayItem, TodayView as View } from "@/lib/today";
import { APPOINTMENT_COLOR, NO_PROJECT_COLOR, projectColor, taskStatusKey } from "@/lib/ui";
import { calendarHref } from "@/lib/calendar";
import { tagColor } from "@/lib/people";
import { Dot, StatusPill } from "./StatusPill";
import { PersonBadges } from "./PersonFilter";
import { BUSY_STYLE, WorkTag } from "./WeekView";
import { RepeatIcon } from "./SeriesPanel";
import { completeTasks } from "@/app/actions/items";

const Badge = ({ i }: { i: DayItem }) => <PersonBadges tags={i.personTags} />;

const time = new Intl.DateTimeFormat("nb-NO", { timeZone: "Europe/Oslo", hour: "2-digit", minute: "2-digit" });

/** dinner: middag i kveld ("" = ikke planlagt, null = ingen familie). */
export function TodayView({ view, today, dinner = null }: { view: View; today: string; dinner?: string | null }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [doneIds, setDoneIds] = useState<Set<string>>(new Set());
  const [error, setError] = useState<string | null>(null);

  function complete(id: string) {
    setError(null);
    setDoneIds((s) => new Set(s).add(id));
    start(async () => {
      const res = await setTaskDone(id, true);
      if (!res.ok) {
        setError(res.message);
        setDoneIds((s) => {
          const n = new Set(s);
          n.delete(id);
          return n;
        });
      } else router.refresh();
    });
  }

  function completeAll(ids: string[]) {
    setError(null);
    setDoneIds((s) => new Set([...s, ...ids]));
    start(async () => {
      const res = await completeTasks(ids);
      if (!res.ok) {
        setError(res.message);
        setDoneIds(new Set());
      } else router.refresh();
    });
  }

  const taskSection = (title: string, items: DayItem[], tone?: "bad") =>
    items.length > 0 && (
      <section className="card space-y-1 py-3">
        <div className="flex items-baseline justify-between gap-3">
          <h2 className={`h2 ${tone === "bad" ? "text-bad" : ""}`}>
            {title} <span className="text-sm font-normal text-muted">{title === "Fokus" ? `${items.length} av 3` : items.length}</span>
          </h2>
          {title === "Forfalt" && items.length > 1 && (
            <button type="button" className="text-sm font-semibold text-brand" disabled={pending} onClick={() => completeAll(items.map((i) => i.id))}>
              Fullfør alle
            </button>
          )}
        </div>
        <ul className="divide-y divide-line">
          {items.map((t) => {
            const done = doneIds.has(t.id);
            return (
              <li key={t.id} className="flex items-center gap-3 py-2.5">
                <button
                  type="button"
                  aria-label={`Fullfør «${t.title}»`}
                  disabled={done || pending}
                  onClick={() => complete(t.id)}
                  className={`flex h-[22px] w-[22px] shrink-0 items-center justify-center rounded-full border-2 text-xs ${done ? "border-[#1f7a4d] bg-[#1f7a4d] text-white" : "border-[#c9d0d8] hover:border-brand"}`}
                >
                  {done ? "✓" : ""}
                </button>
                <div className="min-w-0 flex-1">
                  <Link href={`/oppgave/${t.id}`} className={`flex items-center gap-1.5 text-[15px] break-words hover:text-brand ${done ? "text-muted line-through" : ""}`}>
                    {t.title}
                    {t.repeats && <RepeatIcon className="text-muted" />}
                    {t.work && <WorkTag />}
                  </Link>
                  <div className="flex items-center gap-1.5 text-xs text-muted">
                    <Dot color={t.projectId ? projectColor(t.projectId) : NO_PROJECT_COLOR} />
                    {[t.person, t.project ?? "Uten prosjekt", t.due_date && t.due_date !== today ? `frist ${formatDate(t.due_date, today)}` : null].filter(Boolean).join(" · ")}
                  </div>
                </div>
                <Badge i={t} />
                <StatusPill status={done ? "done" : taskStatusKey(t.status, t.due_date, today)} />
              </li>
            );
          })}
        </ul>
      </section>
    );

  return (
    <div className="space-y-3">
      {error && <p className="text-sm text-bad">{error}</p>}
      <section className="space-y-1.5">
        <div className="flex items-baseline justify-between">
          <h2 className="text-[15px] font-semibold">I dag</h2>
          <Link href={calendarHref("week", today)} className="text-[13px] font-semibold text-brand">Hele uka ›</Link>
        </div>
        {view.appointments.length === 0 ? (
          <p className="rounded-[10px] border border-line bg-white px-3 py-2.5 text-sm text-muted">Ingenting i kalenderen i dag.</p>
        ) : (
          <ul className="space-y-1.5">
            {view.appointments.map((a) => (
              <AppointmentRow key={a.id} a={a} />
            ))}
          </ul>
        )}
        {dinner !== null && (
          <Link href="/middag" className="flex min-h-11 items-center gap-2.5 rounded-[10px] border border-line bg-white px-2.5 py-2 text-sm">
            <span className="w-[84px] shrink-0 text-[13px] font-semibold text-muted">Middag</span>
            <span className={`flex-1 ${dinner ? "font-semibold" : "text-muted"}`}>{dinner || "Hva blir det til middag?"}</span>
            <span className="text-muted">›</span>
          </Link>
        )}
      </section>
      {taskSection("Forfalt", view.overdue, "bad")}
      {taskSection("Frist i dag", view.dueToday)}
      {taskSection("Fokus", view.focus)}
    </div>
  );
}

const t = (iso: string) => time.format(new Date(iso));
const when = (a: DayAppointment) => {
  if (a.all_day || a.span === "middle") return "Hele dagen";
  if (a.span === "last") return `–${t(a.ends_at!)}`;
  if (a.span === "first") return `${t(a.starts_at!)}–`;
  return a.starts_at ? `${t(a.starts_at)}${a.ends_at ? `–${t(a.ends_at)}` : ""}` : "";
};

/** Én avtale som eget kort: tid til venstre, farge etter hvem det gjelder. */
function AppointmentRow({ a }: { a: DayAppointment }) {
  if (a.busy) return <BusyRow a={a} />;
  const color = tagColor(a.personTags, APPOINTMENT_COLOR);
  const sub = [a.location, a.drive, a.project].filter(Boolean).join(" · ");
  const done = a.past || a.status === "cancelled";
  // Ferdig for i dag: hvit og grå kant. Din egen jobb: hvit med JOBB-merke. Ellers: lys bakgrunn i personens farge.
  const style = done
    ? { background: "#fff", border: "1px solid #e3e7ec", borderLeft: "4px solid #c9d0d8" }
    : a.work
      ? { background: "#fff", border: "1px solid #e3e7ec", borderLeft: `4px solid ${color}` }
      : { background: `${color}12`, borderLeft: `4px solid ${color}` };
  return (
    <li>
      <Link
        href={`/avtale/${a.id}`}
        className="flex items-center gap-2.5 rounded-[10px] px-2.5 py-2 hover:brightness-[0.98]"
        style={style}
      >
        <span className="w-[84px] shrink-0 text-[13px] font-semibold tabular-nums" style={{ color: done ? "#5b6673" : APPOINTMENT_COLOR }}>{when(a)}</span>
        <div className="min-w-0 flex-1">
          <div className={`flex items-center gap-1.5 text-sm font-semibold break-words ${done ? "text-muted" : ""} ${a.status === "cancelled" ? "line-through" : ""}`}>
            <span className="min-w-0">{a.title}</span>
            {a.repeats && <RepeatIcon className="shrink-0 text-muted" />}
            {a.status === "cancelled" && <span className="text-xs font-semibold text-bad no-underline">Avlyst</span>}
          </div>
          {sub && <div className="truncate text-xs text-muted">{sub}</div>}
        </div>
        {a.work ? <WorkTag /> : <Badge i={a} />}
      </Link>
    </li>
  );
}

/** Andres jobb eller private avtale: grå og stripete, bare «Jobb»/«Opptatt» og klokkeslett. */
function BusyRow({ a }: { a: DayAppointment }) {
  return (
    <li
      className="flex items-center gap-2.5 rounded-[10px] px-2.5 py-2"
      style={{ background: a.past ? "#fff" : BUSY_STYLE.background, border: a.past ? "1px solid #e3e7ec" : undefined }}
      aria-label={`${a.person ?? ""}: ${a.title} ${when(a)}`}
    >
      <span className="w-[84px] shrink-0 text-[13px] font-semibold tabular-nums text-muted">{when(a)}</span>
      <span className="flex-1 text-sm font-semibold text-muted">{a.title}</span>
      <Badge i={a} />
    </li>
  );
}
