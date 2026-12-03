import Link from "next/link";
import type { Tone, WeekDay, WeekEntry, WeekRow } from "@/lib/week";
import { calendarHref } from "@/lib/calendar";
import { APPOINTMENT_COLOR, STATUS } from "@/lib/ui";
import { SHARED, tagColor } from "@/lib/people";
import { PersonBadge, PersonBadges } from "./PersonFilter";
import { RepeatIcon } from "./SeriesPanel";

/** Tittel med gjentakelsesmerke; avlyste er overstreket. */
export const EntryTitle = ({ e, className = "", workTag = true }: { e: WeekEntry; className?: string; workTag?: boolean }) => (
  <span className={`${className} ${e.cancelled ? "line-through opacity-70" : ""}`}>
    {e.title}
    {e.repeats && <RepeatIcon className="ml-1 inline align-[-2px] opacity-70" />}
    {workTag && e.work && <WorkTag />}
  </span>
);

/** Lite «JOBB»-merke på dine egne jobbting. */
export const WorkTag = () => <span className="ml-1.5 inline-block rounded bg-[#eef0f3] px-1.5 align-[1px] text-[10px] font-bold tracking-wide text-muted">JOBB</span>;

type View = { days: WeekDay[]; rows: WeekRow[] };

export const EntryBadge = ({ e }: { e: WeekEntry }) => <PersonBadges tags={e.personTags} />;

export const TONE: Record<Tone, string> = {
  appt: APPOINTMENT_COLOR,
  due: STATUS.ready.bg,
  focus: STATUS.in_progress.bg,
  overdue: STATUS.overdue.bg,
};
export const LABEL: Record<Tone, string> = { appt: "Avtale", due: "Frist", focus: "Fokus", overdue: "Forfalt" };
/** Grå, stripete blokk for andres jobb og private avtaler. */
export const BUSY_STYLE: React.CSSProperties = {
  background: "repeating-linear-gradient(135deg, #eef0f3 0 8px, #e3e6eb 8px 16px)",
  color: "#5b6673",
  borderColor: "#c9d0d8",
  borderLeftColor: "#c9d0d8",
  boxShadow: "none",
};

/** Lenke til tingen, eller en vanlig blokk når det er andres opptatt-tid (den kan ikke åpnes). */
export function EntryLink({ e, className, style, children }: { e: WeekEntry; className: string; style?: React.CSSProperties; children: React.ReactNode }) {
  if (e.busy) return <div className={className} style={{ ...style, ...BUSY_STYLE }} aria-label={`${e.personName ?? ""}: ${e.title} ${e.top}`}>{children}</div>;
  return <Link href={href(e)} className={className} style={style}>{children}</Link>;
}

export const href = (e: WeekEntry) => (e.kind === "appointment" ? `/avtale/${e.id}` : `/oppgave/${e.id}`);

/** Farge på en avtale: personen den gjelder (første), ellers blå. */
export const apptColor = (e: WeekEntry) => tagColor(e.personTags, TONE.appt);

/** Mobil: én rad per dag, hver ting på én linje med tid til høyre. */
export function WeekDays({ view }: { view: View }) {
  const anyBusy = view.days.some((d) => d.entries.some((e) => e.busy));
  return (
    <div className="space-y-3 md:hidden">
      <div className="overflow-hidden rounded-2xl border border-line bg-white">
        {view.days.map((d) => (
          <div key={d.date} className={`flex gap-3 border-t border-[#f0f2f5] px-3 py-2.5 first:border-t-0 ${d.isToday ? "bg-[#f3f5f7]" : ""}`}>
            <Link href={calendarHref("day", d.date)} className="flex w-11 shrink-0 flex-col items-center pt-0.5" aria-label={`Vis ${d.wd} ${d.num}`}>
              <span className={`text-[11px] font-semibold uppercase ${d.isToday ? "text-brand" : "text-muted"}`}>{d.wd}</span>
              <span className={`text-xl font-bold ${d.isToday ? "text-brand" : ""}`}>{d.num}</span>
            </Link>
            <div className="flex min-w-0 flex-1 flex-col gap-1.5">
              {d.entries.length === 0 && !d.meal && <span className="py-1.5 text-sm text-muted">Ledig</span>}
              {d.entries.map((e) => (
                <EntryLink key={`${e.id}-${e.tone}`} e={e} className="flex min-h-[30px] items-center gap-2 rounded-lg border-l-[3px] px-2 py-1" style={entryStyle(e)}>
                  <EntryBadge e={e} />
                  <EntryTitle e={e} workTag={false} className={`min-w-0 flex-1 text-sm font-semibold break-words ${e.busy ? "text-muted" : ""}`} />
                  {e.work && <WorkTag />}
                  {e.drive && <span className="shrink-0 text-[13px]" title={e.drive} aria-label={e.drive}>🚗</span>}
                  {e.tone === "appt" ? (
                    <span className="shrink-0 text-[13px] text-muted tabular-nums">{e.short}</span>
                  ) : (
                    <span className="h-fit shrink-0 rounded px-1.5 py-0.5 text-[11px] font-semibold whitespace-nowrap text-white" style={{ background: TONE[e.tone] }}>
                      {e.top}
                    </span>
                  )}
                </EntryLink>
              ))}
              {d.meal && <MealLine title={d.meal} date={d.date} />}
            </div>
          </div>
        ))}
      </div>
      {anyBusy && <BusyLegend />}
    </div>
  );
}

/** Stil på én ting i uka: avtaler i personens farge, din jobb hvit, oppgaver hvite med farget kant. */
function entryStyle(e: WeekEntry): React.CSSProperties {
  if (e.tone !== "appt") return { borderColor: TONE[e.tone], background: "#fff", boxShadow: "inset 0 0 0 1px #e3e7ec" };
  const c = apptColor(e);
  return e.work ? { borderColor: c, background: "#fff", boxShadow: "inset 0 0 0 1px #e3e7ec" } : { borderColor: c, background: `${c}14` };
}

/** Middagen den dagen, liten linje nederst. */
export function MealLine({ title, date }: { title: string; date: string }) {
  return (
    <Link href={`/middag?uke=${date}`} className="flex items-center gap-1.5 px-1 py-0.5 text-[13px] text-muted">
      <span aria-hidden>🍽</span> {title}
    </Link>
  );
}

/** Forklaring under kalenderen når andres opptatt-tid vises. */
export function BusyLegend() {
  return (
    <p className="flex items-center gap-2 text-xs text-muted">
      <span className="inline-block h-3 w-[18px] rounded" style={{ background: BUSY_STYLE.background }} />
      Andres jobb og private avtaler: bare klokkeslett
    </p>
  );
}

/** PC: prosjekter som rader, dager som kolonner. */
export function WeekGrid({ view, byPerson = false }: { view: View; byPerson?: boolean }) {
  return (
    <div className="hidden space-y-3 md:block">
      <div className="overflow-x-auto rounded-2xl border border-line bg-white">
        <div className="min-w-[900px]">
          <div className="grid grid-cols-[180px_repeat(7,minmax(0,1fr))] border-b border-line">
            <div className="px-4 py-3 text-xs text-muted">{byPerson ? "Person" : "Prosjekt"}</div>
            {view.days.map((d) => (
              <Link key={d.date} href={calendarHref("day", d.date)} className={`flex items-baseline gap-1.5 border-l border-[#f0f2f5] px-3 py-2.5 hover:bg-paper ${d.isToday ? "bg-[#f3f8f6]" : ""}`}>
                <span className={`text-xs font-semibold uppercase ${d.isToday ? "text-brand" : "text-muted"}`}>{d.wd}</span>
                <span className={`text-lg font-bold ${d.isToday ? "text-brand" : ""}`}>{d.num}</span>
              </Link>
            ))}
          </div>
          {view.rows.length === 0 && byPerson && <p className="px-4 py-8 text-center text-sm text-muted">Velg minst én person over.</p>}
          {view.rows.length === 0 && !byPerson && <p className="px-4 py-8 text-center text-sm text-muted">Ingen avtaler, frister eller fokus denne uka.</p>}
          {view.rows.map((r) => (
            <div key={r.id ?? "none"} className="grid min-h-20 grid-cols-[180px_repeat(7,minmax(0,1fr))] border-b border-[#f0f2f5] last:border-b-0">
              <div className="flex items-start gap-2.5 border-r border-[#f0f2f5] px-4 py-3">
                {byPerson ? (
                  <PersonBadge name={r.name} color={r.color} initial={r.id === SHARED ? "★" : undefined} />
                ) : (
                  <span className="mt-1 h-2.5 w-2.5 shrink-0 rounded-[3px]" style={{ background: r.color }} />
                )}
                {byPerson ? (
                  <span className="text-sm font-semibold">{r.name}</span>
                ) : r.id ? (
                  <Link href={`/prosjekter/${r.id}`} className="text-sm font-semibold break-words hover:text-brand">{r.name}</Link>
                ) : (
                  <span className="text-sm font-semibold">{r.name}</span>
                )}
              </div>
              {r.cells.map((cell, i) => (
                <div key={i} className={`flex flex-col gap-1.5 border-l border-[#f0f2f5] p-2 ${view.days[i].isToday ? "bg-[#f3f8f6]" : ""}`}>
                  {cell.map((e) => (
                    <EntryLink
                      key={`${e.id}-${e.tone}`}
                      e={e}
                      className="flex flex-col gap-px rounded-md px-2 py-1.5 text-white hover:brightness-110"
                      style={byPerson ? { background: r.color, boxShadow: e.tone === "overdue" ? `inset 4px 0 0 ${TONE.overdue}` : undefined } : { background: TONE[e.tone] }}
                    >
                      <span className="text-[11px] opacity-90">{e.top}</span>
                      <EntryTitle e={e} className="text-[13px] leading-tight font-semibold break-words" />
                      {byPerson ? (
                        e.projectName && <span className="text-[11px] opacity-90">{e.projectName}</span>
                      ) : (
                        e.personName && <span className="text-[11px] opacity-90">{e.personName}</span>
                      )}
                    </EntryLink>
                  ))}
                </div>
              ))}
            </div>
          ))}
        </div>
      </div>
      {byPerson ? (
        <p className="text-xs text-muted">Fargen er personen. Felles er ting i Familie uten navn.</p>
      ) : (
      <div className="flex flex-wrap gap-4 text-xs text-muted">
        {(Object.keys(LABEL) as Tone[]).map((t) => (
          <span key={t} className="flex items-center gap-1.5">
            <span className="h-3 w-3 rounded-[3px]" style={{ background: TONE[t] }} />
            {LABEL[t]}
          </span>
        ))}
      </div>
      )}
    </div>
  );
}
