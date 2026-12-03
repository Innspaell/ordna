/** Ukesoversikt på søndag: neste uke og teksten i varselet. Testet i weekly.test.ts. */
import type { PushMessage } from "./reminders";

/** Mandagen i neste uke (fra hvilken som helst dag). */
export function nextWeekStart(today: string): string {
  const d = new Date(`${today}T00:00:00Z`);
  const dow = (d.getUTCDay() + 6) % 7; // man = 0
  d.setUTCDate(d.getUTCDate() + 7 - dow);
  return d.toISOString().slice(0, 10);
}

const n = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`;

export function weeklyMessage(c: { appointments: number; tasks: number; inbox: number }): PushMessage {
  const parts = [c.appointments ? n(c.appointments, "avtale", "avtaler") : null, c.tasks ? n(c.tasks, "frist", "frister") : null].filter(Boolean);
  const week = parts.length ? `${parts.join(" og ")}.` : "Ingenting i kalenderen ennå.";
  const inbox = c.inbox ? `${c.inbox} i innboksen som venter på sortering.` : "Innboksen er tom.";
  return { title: "Uka som kommer", body: `${week} ${inbox}`, url: "/uka", tag: "weekly" };
}
