import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { sendToProfiles, vapidKeys } from "@/lib/push";

export const dynamic = "force-dynamic";

async function signedIn() {
  const supabase = await createClient();
  const { data } = await supabase.auth.getUser();
  if (!data.user) return null;
  const { data: pid } = await supabase.rpc("current_profile_id");
  return pid ? { supabase, profileId: pid as string } : null;
}

/** Offentlig nøkkel for å slå på varsler i nettleseren. */
export async function GET() {
  if (!(await signedIn())) return NextResponse.json({ error: "Ikke logget inn" }, { status: 401 });
  const admin = createAdminClient();
  const keys = admin ? await vapidKeys(admin) : null;
  if (!keys) return NextResponse.json({ error: "Varsler er ikke satt opp ennå." }, { status: 503 });
  return NextResponse.json({ publicKey: keys.publicKey });
}

const isUrl = (s: unknown): s is string => typeof s === "string" && /^https:\/\/[^\s]{10,2000}$/.test(s);
const isKey = (s: unknown): s is string => typeof s === "string" && /^[A-Za-z0-9_-]{8,200}={0,2}$/.test(s);

/** Lagre denne enheten (action: subscribe), fjerne den (unsubscribe) eller sende et prøvevarsel (test). */
export async function POST(req: NextRequest) {
  const me = await signedIn();
  if (!me) return NextResponse.json({ error: "Ikke logget inn" }, { status: 401 });
  const body = (await req.json().catch(() => null)) as { action?: string; endpoint?: unknown; keys?: { p256dh?: unknown; auth?: unknown } } | null;
  const admin = createAdminClient();

  if (body?.action === "test") {
    if (!admin) return NextResponse.json({ error: "Varsler er ikke satt opp ennå." }, { status: 503 });
    const r = await sendToProfiles(admin, [me.profileId], { title: "Ordna", body: "Varsler virker på denne enheten 👍", url: "/", tag: "test" });
    return NextResponse.json(r);
  }

  if (!isUrl(body?.endpoint)) return NextResponse.json({ error: "Ugyldig enhet" }, { status: 400 });

  if (body?.action === "unsubscribe") {
    await me.supabase.from("push_subscriptions").delete().eq("endpoint", body.endpoint);
    return NextResponse.json({ ok: true });
  }

  if (!isKey(body?.keys?.p256dh) || !isKey(body?.keys?.auth)) return NextResponse.json({ error: "Ugyldig enhet" }, { status: 400 });
  // Samme enhet kan ha vært brukt av en annen i familien: den nye innloggingen overtar
  if (admin) await admin.from("push_subscriptions").delete().eq("endpoint", body.endpoint).neq("profile_id", me.profileId);
  await me.supabase.from("push_subscriptions").delete().eq("endpoint", body.endpoint);
  const { error } = await me.supabase.from("push_subscriptions").insert({ endpoint: body.endpoint, p256dh: body.keys!.p256dh, auth: body.keys!.auth });
  if (error) return NextResponse.json({ error: "Kunne ikke lagre" }, { status: 500 });
  return NextResponse.json({ ok: true });
}
