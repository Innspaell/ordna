"use client";

import { useEffect, useState } from "react";
import { setWeeklySummary } from "@/app/actions/family";

type State = "checking" | "unsupported" | "ios-install" | "denied" | "off" | "on";

const b64ToBytes = (b64: string) => {
  const s = atob((b64 + "=".repeat((4 - (b64.length % 4)) % 4)).replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(s, (c) => c.charCodeAt(0));
};

const isIos = () => /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
const isStandalone = () => window.matchMedia("(display-mode: standalone)").matches || (navigator as unknown as { standalone?: boolean }).standalone === true;

/** Slå på varsler på denne enheten. På iPhone må Ordna først ligge på Hjem-skjermen. */
export function PushSetup({ weekly }: { weekly: boolean }) {
  const [weeklyOn, setWeeklyOn] = useState(weekly);
  const [state, setState] = useState<State>("checking");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  useEffect(() => {
    (async () => {
      if (!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) {
        setState(isIos() && !isStandalone() ? "ios-install" : "unsupported");
        return;
      }
      if (Notification.permission === "denied") return setState("denied");
      const reg = await navigator.serviceWorker.register("/sw.js");
      const sub = await reg.pushManager.getSubscription();
      setState(sub ? "on" : "off");
    })().catch(() => setState("unsupported"));
  }, []);

  async function turnOn() {
    setBusy(true);
    setMsg(null);
    try {
      const perm = await Notification.requestPermission();
      if (perm !== "granted") {
        setState(perm === "denied" ? "denied" : "off");
        return;
      }
      const keyRes = await fetch("/api/push");
      const { publicKey, error } = await keyRes.json();
      if (!publicKey) throw new Error(error ?? "Varsler er ikke satt opp ennå.");
      const reg = await navigator.serviceWorker.register("/sw.js");
      await navigator.serviceWorker.ready;
      const sub = (await reg.pushManager.getSubscription()) ?? (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64ToBytes(publicKey) }));
      const res = await fetch("/api/push", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "subscribe", ...sub.toJSON() }) });
      if (!res.ok) throw new Error("Kunne ikke lagre enheten.");
      setState("on");
    } catch (e) {
      setMsg(e instanceof Error ? e.message : "Noe gikk galt.");
    } finally {
      setBusy(false);
    }
  }

  async function turnOff() {
    setBusy(true);
    setMsg(null);
    try {
      const reg = await navigator.serviceWorker.getRegistration("/sw.js");
      const sub = await reg?.pushManager.getSubscription();
      if (sub) {
        await fetch("/api/push", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "unsubscribe", endpoint: sub.endpoint }) });
        await sub.unsubscribe();
      }
      setState("off");
    } finally {
      setBusy(false);
    }
  }

  async function test() {
    setBusy(true);
    setMsg(null);
    const res = await fetch("/api/push", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "test" }) });
    const r = await res.json().catch(() => ({}));
    setMsg(res.ok && r.sent ? "Sendt. Det skal komme et varsel nå." : (r.error ?? "Fant ingen enhet å sende til."));
    setBusy(false);
  }

  return (
    <section className="card space-y-2 py-3">
      <h2 className="h2">Varsler</h2>
      {state === "checking" && <p className="text-sm text-muted">Sjekker …</p>}
      {state === "ios-install" && (
        <p className="text-sm text-muted">
          På iPhone må Ordna ligge på Hjem-skjermen for å få varsler. Trykk Del <span aria-hidden>⎋</span> i Safari, velg «Legg til på Hjem-skjerm», og åpne Ordna derfra.
        </p>
      )}
      {state === "unsupported" && <p className="text-sm text-muted">Denne nettleseren kan ikke vise varsler.</p>}
      {state === "denied" && <p className="text-sm text-muted">Varsler er blokkert for Ordna. Slå dem på i innstillingene for nettleseren eller telefonen.</p>}
      {state === "off" && (
        <>
          <p className="text-sm text-muted">Få påminnelse før avtaler og frister på denne enheten.</p>
          <button type="button" className="btn-primary" disabled={busy} onClick={turnOn}>{busy ? "Slår på …" : "Slå på varsler"}</button>
        </>
      )}
      {state === "on" && (
        <div className="flex flex-wrap items-center gap-2">
          <span className="flex-1 text-sm">Varsler er på for denne enheten.</span>
          <button type="button" className="btn-ghost py-1.5" disabled={busy} onClick={test}>Send prøvevarsel</button>
          <button type="button" className="btn-ghost py-1.5" disabled={busy} onClick={turnOff}>Slå av</button>
        </div>
      )}
      {state === "on" && (
        <label className="flex items-center gap-2 pt-1 text-sm">
          <input
            type="checkbox"
            className="h-5 w-5 accent-[#2f6f5e]"
            checked={weeklyOn}
            onChange={async (e) => {
              const on = e.target.checked;
              setWeeklyOn(on);
              const r = await setWeeklySummary(on);
              if (!r.ok) {
                setWeeklyOn(!on);
                setMsg(r.message);
              }
            }}
          />
          Ukesoversikt søndag kl 18
        </label>
      )}
      {msg && <p className="text-sm text-muted">{msg}</p>}
    </section>
  );
}
