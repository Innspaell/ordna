import "server-only";
import webpush from "web-push";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { PushMessage } from "./reminders";

const SUBJECT = "mailto:hei@innspaell.no";

/**
 * VAPID-nøklene ligger i app_secrets (bare serveren kan lese). Lages første gang de trengs,
 * så de aldri går gjennom chat, kode eller miljøvariabler.
 */
export async function vapidKeys(admin: SupabaseClient): Promise<{ publicKey: string; privateKey: string } | null> {
  const read = async () => {
    const { data } = await admin.from("app_secrets").select("key, value").in("key", ["vapid_public", "vapid_private"]);
    const pub = data?.find((r) => r.key === "vapid_public")?.value as string | undefined;
    const priv = data?.find((r) => r.key === "vapid_private")?.value as string | undefined;
    return pub && priv ? { publicKey: pub, privateKey: priv } : null;
  };
  const found = await read();
  if (found) return found;
  const k = webpush.generateVAPIDKeys();
  // To samtidige kall: den første vinner, den andre leser på nytt
  await admin.from("app_secrets").upsert(
    [
      { key: "vapid_public", value: k.publicKey },
      { key: "vapid_private", value: k.privateKey },
    ],
    { onConflict: "key", ignoreDuplicates: true },
  );
  return read();
}

type Sub = { id: string; profile_id: string; endpoint: string; p256dh: string; auth: string };

/** Sender meldingen til alle enhetene til disse personene. Enheter som ikke finnes lenger, slettes. */
export async function sendToProfiles(admin: SupabaseClient, profileIds: string[], message: PushMessage): Promise<{ sent: number; removed: number }> {
  if (!profileIds.length) return { sent: 0, removed: 0 };
  const keys = await vapidKeys(admin);
  if (!keys) return { sent: 0, removed: 0 };
  const { data } = await admin.from("push_subscriptions").select("id, profile_id, endpoint, p256dh, auth").in("profile_id", profileIds);
  const subs = (data ?? []) as Sub[];
  let sent = 0;
  const gone: string[] = [];
  await Promise.all(
    subs.map(async (s) => {
      try {
        await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, JSON.stringify(message), {
          vapidDetails: { subject: SUBJECT, publicKey: keys.publicKey, privateKey: keys.privateKey },
          TTL: 60 * 60,
          urgency: "high",
          timeout: 5000,
        });
        sent++;
      } catch (e) {
        const code = (e as { statusCode?: number }).statusCode;
        if (code === 404 || code === 410) gone.push(s.id);
      }
    }),
  );
  if (gone.length) await admin.from("push_subscriptions").delete().in("id", gone);
  return { sent, removed: gone.length };
}
