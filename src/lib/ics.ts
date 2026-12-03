/**
 * Kalenderfil (ICS, RFC 5545) for abonnement i iPhone-kalenderen og andre kalendere.
 * Rene funksjoner, testet i ics.test.ts.
 */
import { osloParts } from "./item-edit";

export type FeedRow = {
  id: string;
  title: string;
  starts_at: string;
  ends_at: string | null;
  all_day: boolean;
  location: string | null;
  notes: string | null;
  status: string;
  updated_at: string;
  /** «work» eller «private» for andres opptatt-tid, ellers null */
  busy: string | null;
  /** Navn på personene (egne) eller eieren (opptatt) */
  who: string | null;
};

const SITE = "https://ordna-eta.vercel.app";

const esc = (s: string) => s.replace(/\\/g, "\\\\").replace(/;/g, "\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");
const utc = (iso: string) => new Date(iso).toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
const ymd = (date: string) => date.replace(/-/g, "");
const addDay = (date: string) => {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10);
};

/** Bretter linjer slik at ingen er lengre enn 75 byte (UTF-8), uten å dele tegn. */
function fold(line: string): string {
  const out: string[] = [];
  let cur = "";
  let bytes = 0;
  for (const ch of line) {
    const b = Buffer.byteLength(ch);
    const limit = out.length === 0 ? 75 : 74; // fortsettelseslinjer starter med mellomrom
    if (bytes + b > limit) {
      out.push(cur);
      cur = "";
      bytes = 0;
    }
    cur += ch;
    bytes += b;
  }
  out.push(cur);
  return out.map((l, i) => (i === 0 ? l : ` ${l}`)).join("\r\n");
}

function event(r: FeedRow, stamp: string): string[] {
  const lines = ["BEGIN:VEVENT", `UID:${r.id}@ordna`, `DTSTAMP:${stamp}`, `LAST-MODIFIED:${utc(r.updated_at)}`];
  if (r.all_day) {
    const start = osloParts(r.starts_at).date;
    const end = r.ends_at ? addDay(osloParts(r.ends_at).date) : addDay(start);
    lines.push(`DTSTART;VALUE=DATE:${ymd(start)}`, `DTEND;VALUE=DATE:${ymd(end)}`);
  } else {
    const end = r.ends_at ?? new Date(Date.parse(r.starts_at) + 3600_000).toISOString();
    lines.push(`DTSTART:${utc(r.starts_at)}`, `DTEND:${utc(end)}`);
  }
  const summary = r.busy ? `${r.who ?? "Noen"}: ${r.title}` : r.who ? `${r.title} (${r.who})` : r.title;
  lines.push(`SUMMARY:${esc(summary)}`);
  if (r.location) lines.push(`LOCATION:${esc(r.location)}`);
  if (r.notes) lines.push(`DESCRIPTION:${esc(r.notes)}`);
  if (!r.busy) lines.push(`URL:${SITE}/avtale/${r.id}`);
  lines.push("TRANSP:OPAQUE");
  if (r.status === "cancelled") lines.push("STATUS:CANCELLED");
  lines.push("END:VEVENT");
  return lines;
}

export function buildIcs(rows: FeedRow[], now: Date = new Date()): string {
  const stamp = utc(now.toISOString());
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//InnSpaell AS//Ordna//NO",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    "X-WR-CALNAME:Ordna",
    "X-WR-TIMEZONE:Europe/Oslo",
    "REFRESH-INTERVAL;VALUE=DURATION:PT1H",
    "X-PUBLISHED-TTL:PT1H",
    ...rows.flatMap((r) => event(r, stamp)),
    "END:VCALENDAR",
  ];
  return lines.map(fold).join("\r\n") + "\r\n";
}
