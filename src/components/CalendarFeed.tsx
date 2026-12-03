"use client";

import { useState, useTransition } from "react";
import { removeCalendarFeed, resetCalendarFeed } from "@/app/actions/family";

/** Ordna i iPhone-kalenderen: en hemmelig lenke kalenderen abonnerer på. */
export function CalendarFeed({ token: initial }: { token: string | null }) {
  const [token, setToken] = useState(initial);
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<string | null>(null);
  const host = typeof window === "undefined" ? "ordna-eta.vercel.app" : window.location.host;
  const https = token ? `https://${host}/api/kalender/${token}.ics` : "";
  const webcal = https.replace(/^https:/, "webcal:");

  const make = () =>
    start(async () => {
      setMsg(null);
      const r = await resetCalendarFeed();
      if (r.ok) setToken(r.data ?? null);
      else setMsg(r.message);
    });

  return (
    <section className="card space-y-2 py-3">
      <h2 className="h2">Ordna i iPhone-kalenderen</h2>
      <p className="text-sm text-muted">Se avtalene i Ordna i kalenderen du bruker fra før. Andres jobb og private avtaler vises bare som opptatt. Oppdateres av kalenderen, vanligvis hver time.</p>
      {!token ? (
        <button type="button" className="btn-primary" disabled={pending} onClick={make}>{pending ? "Lager …" : "Lag kalenderlenke"}</button>
      ) : (
        <div className="space-y-2">
          <a href={webcal} className="btn-primary w-full">Abonner i Kalender</a>
          <div className="flex gap-2">
            <button
              type="button"
              className="btn-ghost flex-1 py-1.5"
              onClick={async () => {
                await navigator.clipboard?.writeText(https);
                setMsg("Lenken er kopiert. Den er hemmelig: del den bare med deg selv.");
              }}
            >
              Kopier lenke
            </button>
            <button type="button" className="btn-ghost py-1.5" disabled={pending} onClick={make}>Ny lenke</button>
            <button
              type="button"
              className="btn-ghost py-1.5"
              disabled={pending}
              onClick={() =>
                start(async () => {
                  const r = await removeCalendarFeed();
                  if (r.ok) setToken(null);
                  else setMsg(r.message);
                })
              }
            >
              Slå av
            </button>
          </div>
          <p className="text-xs text-muted">Virker ikke «Abonner»? På iPhone: Innstillinger → Kalender → Kontoer → Legg til konto → Annet → Legg til abonnert kalender, og lim inn lenken. «Ny lenke» gjør at den gamle slutter å virke.</p>
        </div>
      )}
      {msg && <p className="text-sm text-muted">{msg}</p>}
    </section>
  );
}
