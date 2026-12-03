import { describe, expect, it } from "vitest";
import { buildIcs, type FeedRow } from "./ics";

const base: FeedRow = { id: "a1", title: "Svømming", starts_at: "2026-12-10T16:30:00Z", ends_at: "2026-12-10T18:00:00Z", all_day: false, location: "Stjørdalshallen", notes: null, status: "ready", updated_at: "2026-12-01T10:00:00Z", busy: null, who: "Ingrid" };
const now = new Date("2026-12-03T22:00:00Z");

describe("buildIcs", () => {
  it("kalender med navn, oppdatering og CRLF", () => {
    const ics = buildIcs([], now);
    expect(ics.startsWith("BEGIN:VCALENDAR\r\nVERSION:2.0\r\n")).toBe(true);
    expect(ics).toContain("X-WR-CALNAME:Ordna\r\n");
    expect(ics).toContain("REFRESH-INTERVAL;VALUE=DURATION:PT1H\r\n");
    expect(ics.endsWith("END:VCALENDAR\r\n")).toBe(true);
  });
  it("avtale med klokkeslett i UTC, sted og hvem", () => {
    const ics = buildIcs([base], now);
    expect(ics).toContain("UID:a1@ordna\r\n");
    expect(ics).toContain("DTSTART:20261210T163000Z\r\n");
    expect(ics).toContain("DTEND:20261210T180000Z\r\n");
    expect(ics).toContain("SUMMARY:Svømming (Ingrid)\r\n");
    expect(ics).toContain("LOCATION:Stjørdalshallen\r\n");
    expect(ics).toContain("URL:https://ordna-eta.vercel.app/avtale/a1\r\n");
  });
  it("hele dagen bruker dato i Oslo, slutt dagen etter; uten slutt blir det én time", () => {
    const ics = buildIcs([{ ...base, id: "a2", all_day: true, starts_at: "2026-12-17T23:00:00Z", ends_at: null, who: null }], now);
    expect(ics).toContain("DTSTART;VALUE=DATE:20261218\r\nDTEND;VALUE=DATE:20261219\r\n");
    const ics2 = buildIcs([{ ...base, id: "a3", ends_at: null }], now);
    expect(ics2).toContain("DTEND:20261210T173000Z\r\n");
  });
  it("opptatt: «Marthe: Jobb», ingen lenke; avlyst får STATUS:CANCELLED", () => {
    const ics = buildIcs([{ ...base, id: "busy-x", title: "Jobb", busy: "work", who: "Marthe", location: null }, { ...base, id: "c1", status: "cancelled" }], now);
    expect(ics).toContain("SUMMARY:Marthe: Jobb\r\n");
    expect(ics).toContain("TRANSP:OPAQUE\r\n");
    expect(ics).not.toContain("/avtale/busy-x");
    expect(ics).toContain("STATUS:CANCELLED\r\n");
  });
  it("tegn escapes og lange linjer brettes på 75 byte", () => {
    const ics = buildIcs([{ ...base, title: "Møte; med, kunde\\x", notes: "Linje 1\nLinje 2 " + "æ".repeat(60), who: null }], now);
    expect(ics).toContain("SUMMARY:Møte\; med\\, kunde\\\\x\r\n");
    const desc = ics.split("\r\n").filter((l) => l.startsWith("DESCRIPTION") || l.startsWith(" "));
    expect(desc.every((l) => Buffer.byteLength(l) <= 75)).toBe(true);
    expect(desc.join("\r\n")).toContain("Linje 1\\nLinje 2");
  });
});
