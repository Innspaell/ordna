/**
 * Påminnelser: valgene i editorene og teksten i varselet. Rene funksjoner, testet i reminders.test.ts.
 * remind_minutes = minutter før start (avtale) eller før fristdagen kl 00 Oslo (oppgave).
 */
import { osloParts } from "./item-edit";

export type ReminderChoice = { value: number | null; label: string };

export const APPOINTMENT_REMINDERS: ReminderChoice[] = [
  { value: null, label: "Ingen" },
  { value: 15, label: "15 min før" },
  { value: 30, label: "30 min før" },
  { value: 60, label: "1 t før" },
  { value: 120, label: "2 t før" },
  { value: 1440, label: "1 dag før" },
];

export const TASK_REMINDERS: ReminderChoice[] = [
  { value: null, label: "Ingen" },
  { value: -480, label: "På dagen kl 08" },
  { value: 360, label: "Dagen før kl 18" },
];

/** Nye avtaler med klokkeslett får påminnelse litt før. */
export const DEFAULT_APPOINTMENT_REMINDER = 30;

const choicesFor = (kind: "task" | "appointment") => (kind === "task" ? TASK_REMINDERS : APPOINTMENT_REMINDERS);

export const isReminderChoice = (kind: "task" | "appointment", v: number | null) => choicesFor(kind).some((c) => c.value === v);

export const reminderLabel = (kind: "task" | "appointment", v: number | null) => choicesFor(kind).find((c) => c.value === v)?.label ?? "Ingen";

export type DueReminder = {
  item_id: string;
  kind: "task" | "appointment" | string;
  title: string;
  starts_at: string | null;
  all_day: boolean;
  due_date: string | null;
  location: string | null;
};

export type PushMessage = { title: string; body: string; url: string; tag: string };

const nextDay = (iso: string) => {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10);
};

function dayWord(date: string, today: string): string {
  if (date === today) return "I dag";
  if (date === nextDay(today)) return "I morgen";
  return `${Number(date.slice(8))}.${Number(date.slice(5, 7))}.`;
}

export function notificationFor(r: DueReminder, now: Date = new Date()): PushMessage {
  const today = osloParts(now.toISOString()).date;
  if (r.kind === "appointment" && r.starts_at) {
    const s = osloParts(r.starts_at);
    const when = r.all_day ? `${dayWord(s.date, today)}, hele dagen` : `${dayWord(s.date, today)} kl ${s.time}`;
    return { title: r.title, body: [when, r.location].filter(Boolean).join(" · "), url: `/avtale/${r.item_id}`, tag: `item-${r.item_id}` };
  }
  const due = r.due_date ? `Frist ${dayWord(r.due_date, today).toLowerCase()}` : "Påminnelse";
  return { title: r.title, body: due, url: `/oppgave/${r.item_id}`, tag: `item-${r.item_id}` };
}
