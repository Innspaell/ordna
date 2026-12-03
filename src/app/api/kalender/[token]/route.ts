import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { buildIcs, type FeedRow } from "@/lib/ics";

export const dynamic = "force-dynamic";

/** Kalenderabonnement (ICS). Lenken er hemmelig; databasen gir bare det personen selv ser i Ordna. */
export async function GET(_req: Request, { params }: { params: Promise<{ token: string }> }) {
  const token = (await params).token.replace(/\.ics$/, "");
  if (!/^[0-9a-f]{64}$/.test(token)) return new NextResponse("Ikke funnet", { status: 404 });
  const admin = createAdminClient();
  if (!admin) return new NextResponse("Ikke satt opp", { status: 503 });
  const { data: feed } = await admin.from("calendar_feeds").select("profile_id").eq("token", token).maybeSingle();
  if (!feed) return new NextResponse("Ikke funnet", { status: 404 });
  const { data, error } = await admin.rpc("calendar_feed", { p_token: token });
  if (error) return new NextResponse("Feil", { status: 500 });
  return new NextResponse(buildIcs((data ?? []) as FeedRow[]), {
    headers: {
      "Content-Type": "text/calendar; charset=utf-8",
      "Content-Disposition": 'inline; filename="ordna.ics"',
      "Cache-Control": "private, max-age=900",
    },
  });
}
