import { describe, expect, it } from "vitest";
import { APPOINTMENT_REMINDERS, DEFAULT_APPOINTMENT_REMINDER, isReminderChoice, notificationFor, reminderLabel, TASK_REMINDERS } from "./reminders";

describe("valg", () => {
  it("avtaler: ingen, 15 min, 30 min, 1 t, 2 t, 1 dag; oppgaver: på dagen kl 08, dagen før kl 18", () => {
    expect(APPOINTMENT_REMINDERS.map((c) => c.value)).toEqual([null, 15, 30, 60, 120, 1440]);
    expect(TASK_REMINDERS.map((c) => c.value)).toEqual([null, -480, 360]);
    expect(DEFAULT_APPOINTMENT_REMINDER).toBe(30);
  });
  it("bare kjente valg godtas", () => {
    expect(isReminderChoice("appointment", 30)).toBe(true);
    expect(isReminderChoice("appointment", -480)).toBe(false);
    expect(isReminderChoice("task", 360)).toBe(true);
    expect(isReminderChoice("task", null)).toBe(true);
    expect(isReminderChoice("task", 17)).toBe(false);
  });
  it("tekst", () => {
    expect(reminderLabel("appointment", 60)).toBe("1 t før");
    expect(reminderLabel("task", -480)).toBe("På dagen kl 08");
    expect(reminderLabel("task", null)).toBe("Ingen");
  });
});

describe("notificationFor", () => {
  const now = new Date("2026-12-10T16:00:00Z"); // 17:00 i Oslo
  it("avtale: tittel, klokkeslett, sted og lenke", () => {
    expect(notificationFor({ item_id: "a1", kind: "appointment", title: "Svømming", starts_at: "2026-12-10T16:30:00Z", all_day: false, due_date: null, location: "Stjørdalshallen" }, now)).toEqual({
      title: "Svømming",
      body: "I dag kl 17:30 · Stjørdalshallen",
      url: "/avtale/a1",
      tag: "item-a1",
    });
  });
  it("avtale i morgen og hele dagen", () => {
    expect(notificationFor({ item_id: "a2", kind: "appointment", title: "Juleavslutning", starts_at: "2026-12-10T23:00:00Z", all_day: true, due_date: null, location: null }, now).body).toBe("I morgen, hele dagen");
  });
  it("oppgave: frist i dag eller i morgen", () => {
    expect(notificationFor({ item_id: "t1", kind: "task", title: "Betal SFO", starts_at: null, all_day: false, due_date: "2026-12-10", location: null }, now)).toEqual({ title: "Betal SFO", body: "Frist i dag", url: "/oppgave/t1", tag: "item-t1" });
    expect(notificationFor({ item_id: "t2", kind: "task", title: "Pakk sekk", starts_at: null, all_day: false, due_date: "2026-12-11", location: null }, now).body).toBe("Frist i morgen");
  });
});
