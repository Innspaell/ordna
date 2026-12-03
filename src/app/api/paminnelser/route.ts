import { NextResponse, type NextRequest } from "next/server";
import { timingSafeEqual } from "node:crypto";
import { createAdminClient } from "@/lib/supabase/admin";
import { notificationFor, type DueReminder } from "@/lib/reminders";
import { sendToProfiles } from "@/lib/push";
import { weeklyMessage } from "@/lib/weekly";

export const dynamic = "force-dynamic";

/**
 * Kalles av databasen (pg_cron + pg_net) hvert 5. minutt med hemmeligheten i x-ordna-cron.
 * Sender påminnelser som er klare. Trygt å kalle flere ganger: hver påminnelse merkes som sendt i databasen.
 */
export async function POST(req: NextRequest) {
  const admin = createAdminClient();
  if (!admin) return NextResponse.json({ error: "Mangler SUPABASE_SERVICE_ROLE_KEY" }, { status: 503 });

  const given = req.headers.get("x-ordna-cron") ?? "";
  const { data: secret } = await admin.from("app_secrets").select("value").eq("key", "cron_secret").maybeSingle();
  const expected = (secret?.value as string | undefined) ?? "";
  const ok = expected.length > 0 && given.length === expected.length && timingSafeEqual(Buffer.from(given), Buffer.from(expected));
  if (!ok) return NextResponse.json({ error: "Ikke tillatt" }, { status: 401 });

  const now = new Date();
  const { data, error } = await admin.rpc("claim_due_reminders", { p_now: now.toISOString() });
  if (error) return NextResponse.json({ error: "Kunne ikke hente påminnelser" }, { status: 500 });

  type Row = DueReminder & { profile_id: string };
  const byItem = new Map<string, { row: Row; people: string[] }>();
  for (const r of (data ?? []) as Row[]) {
    const e = byItem.get(r.item_id) ?? { row: r, people: [] };
    e.people.push(r.profile_id);
    byItem.set(r.item_id, e);
  }
  let sent = 0;
  for (const { row, people } of byItem.values()) {
    sent += (await sendToProfiles(admin, people, notificationFor(row, now))).sent;
  }

  // Søndag fra kl 18: ukesoversikt til dem som har den på (databasen bestemmer når, og bare én gang)
  const { data: weekly } = await admin.rpc("claim_weekly_summaries", { p_now: now.toISOString() });
  type W = { profile_id: string; appointments: number; tasks: number; inbox: number };
  for (const w of (weekly ?? []) as W[]) {
    sent += (await sendToProfiles(admin, [w.profile_id], weeklyMessage(w))).sent;
  }
  return NextResponse.json({ reminders: byItem.size, weekly: (weekly ?? []).length, sent });
}
