/** Tavla: beskjeder, fast info og bilder i Familie. */
import { addDays } from "./week";
import { isValidDate } from "./inbox";

export type BoardKind = "message" | "info" | "image";
export const BOARD_TABS: { kind: BoardKind; label: string }[] = [
  { kind: "message", label: "Beskjeder" },
  { kind: "info", label: "Fast info" },
  { kind: "image", label: "Bilder" },
];

const WEEKDAY = ["Søndag", "Mandag", "Tirsdag", "Onsdag", "Torsdag", "Fredag", "Lørdag"];
const dow = (iso: string) => new Date(`${iso}T00:00:00Z`).getUTCDay();

/** Hurtigvalg for hvor lenge en beskjed skal stå. Søndag = slutten av denne uka. */
export function expiryChoices(today: string): { label: string; value: string | null }[] {
  const sunday = addDays(today, (7 - dow(today)) % 7);
  const choices: { label: string; value: string | null }[] = [
    { label: "Til den fjernes", value: null },
    { label: "I dag", value: today },
    { label: "I morgen", value: addDays(today, 1) },
  ];
  if (sunday > addDays(today, 1)) choices.push({ label: WEEKDAY[0], value: sunday });
  choices.push({ label: "Om en uke", value: addDays(today, 7) });
  return choices;
}

export function expiryLabel(expires: string | null, today: string): string {
  if (!expires) return "til den fjernes";
  if (expires === today) return "forsvinner i kveld";
  if (expires === addDays(today, 1)) return "til i morgen";
  return `til ${expires.slice(8, 10)}.${expires.slice(5, 7)}.`;
}

export const isActivePost = (p: { expires_on: string | null }, today: string) => !p.expires_on || p.expires_on >= today;

export type PostInput = { kind: BoardKind; body: string; label?: string | null; tagged: string[]; expires_on?: string | null; image_path?: string | null };
export type PostRow = { kind: BoardKind; body: string; label: string | null; tagged: string[]; expires_on: string | null; image_path: string | null };

export function postInput(i: PostInput, today: string): { ok: true; row: PostRow } | { ok: false; message: string } {
  const kind: BoardKind = i.kind === "info" || i.kind === "image" ? i.kind : "message";
  let body = (i.body ?? "").trim();
  const label = (i.label ?? "").trim();
  const image_path = i.image_path?.trim() || null;
  if (kind === "image" && !image_path) return { ok: false, message: "Velg et bilde." };
  if (kind === "image" && !body) body = "Bilde";
  if (!body) return { ok: false, message: "Skriv noe først." };
  if (body.length > 2000) return { ok: false, message: "Teksten er for lang." };
  if (kind === "info" && !label) return { ok: false, message: "Skriv hva det gjelder, for eksempel Wifi." };
  if (label.length > 80) return { ok: false, message: "Navnet er for langt." };
  const expires = kind === "info" ? null : (i.expires_on ?? null);
  if (expires && (!isValidDate(expires) || expires < today)) return { ok: false, message: "Velg en dato fra i dag og fremover." };
  return { ok: true, row: { kind, body, label: kind === "info" ? label : null, tagged: [...new Set(i.tagged ?? [])], expires_on: expires, image_path } };
}
