"use client";

import { useCallback, useEffect, useState } from "react";
import { Section } from "./ui";

interface Order { id: string; at: string; app: string; amount?: number; ask?: boolean }
interface Data { orders: number; total: number; list: Order[] }

const when = (iso: string) => new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" }).format(new Date(iso));

/** Dashboard → Bahar ka khana: food orders read from bank SMS. */
export default function FoodOrders({ appKey, onToast }: { appKey: string; onToast: (m: string) => void }) {
  const [d, setD] = useState<Data | null>(null);
  const [busy, setBusy] = useState(false);
  const load = useCallback(() => {
    fetch("/api/sms", { headers: { "x-app-key": appKey }, cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then(setD)
      .catch(() => {});
  }, [appKey]);
  useEffect(load, [load]);

  const answer = async (id: string, yes: boolean) => {
    setBusy(true);
    const r = await fetch("/api/sms", { method: "POST", headers: { "content-type": "application/json", "x-app-key": appKey }, body: JSON.stringify({ id, yes }) }).then((x) => x.json()).catch(() => ({ error: "No connection" }));
    setBusy(false);
    if (r.error) return onToast(r.error);
    setD(r);
    onToast(yes ? "Gin liya" : "Hata diya");
  };

  return (
    <Section title="Bahar ka khana" footer="Bank ke SMS se. Sirf app, amount aur time save hota hai, SMS ka text nahi. Pakka order hataya nahi ja sakta.">
      <div className="row">
        <div className="grow">
          <div>{d ? `${d.orders} order · ₹${d.total.toLocaleString("en-IN")}` : "…"}</div>
          <div className="secondary small">Pichhle 7 din</div>
        </div>
      </div>
      {d?.list.map((o) => (
        <div className="row" key={o.id}>
          <div className="grow">
            <div>
              {o.app}
              {o.amount ? ` · ₹${o.amount.toLocaleString("en-IN")}` : ""}
            </div>
            <div className="secondary small">{o.ask ? "Khaana mangwaya tha?" : when(o.at)}</div>
          </div>
          {o.ask && (
            <>
              <button className="btn-tinted" disabled={busy} onClick={() => answer(o.id, true)}>Haan</button>
              <button className="btn-tinted" disabled={busy} onClick={() => answer(o.id, false)}>Nahi</button>
            </>
          )}
        </div>
      ))}
    </Section>
  );
}
