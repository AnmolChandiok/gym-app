"use client";

import { useCallback, useEffect, useState } from "react";
import MailWatch, { type Mail } from "./MailWatch";
import { Section } from "./ui";

type Via = "sms" | "bank" | "app";
interface Order { id: string; at: string; app: string; amount?: number; ask?: boolean; place?: string; items?: string; via?: Via[] }
interface Data { orders: number; total: number; list: Order[]; mail: Mail | null }

const SEEN_BY: Record<Via, string> = { sms: "SMS", bank: "bank mail", app: "order mail" };

const when = (iso: string) => new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" }).format(new Date(iso));

/** Dashboard → Bahar ka khana: food orders read from bank SMS, bank mails and the food apps' own mails. */
export default function FoodOrders({ appKey, onToast }: { appKey: string; onToast: (m: string) => void }) {
  const [d, setD] = useState<Data | null>(null);
  const [busy, setBusy] = useState(false);
  const load = useCallback(async (): Promise<Data | null> => {
    const r = await fetch("/api/sms", { headers: { "x-app-key": appKey }, cache: "no-store" }).then((x) => (x.ok ? x.json() : null)).catch(() => null);
    if (r) setD(r);
    return r;
  }, [appKey]);
  useEffect(() => void load(), [load]);

  const answer = async (id: string, yes: boolean) => {
    setBusy(true);
    const r = await fetch("/api/sms", { method: "POST", headers: { "content-type": "application/json", "x-app-key": appKey }, body: JSON.stringify({ id, yes }) }).then((x) => x.json()).catch(() => ({ error: "No connection" }));
    setBusy(false);
    if (r.error) return onToast(r.error);
    setD(r);
    onToast(yes ? "Gin liya" : "Hata diya");
  };

  return (
    <Section title="Bahar ka khana" footer="SMS aur email se. App, amount, time, order number, restaurant aur dish save hote hain. SMS ya mail ka text, balance aur account number nahi. Pakka order hataya nahi ja sakta.">
      <div className="row">
        <div className="grow">
          <div>{d ? `${d.orders} order · ₹${d.total.toLocaleString("en-IN")}` : "…"}</div>
          <div className="secondary small">Pichhle 7 din</div>
        </div>
      </div>
      {d && <MailWatch appKey={appKey} mail={d.mail} onToast={onToast} onCheck={load} />}
      {d?.list.map((o) => (
        <div className="row" key={o.id}>
          <div className="grow">
            <div>
              {o.app}
              {o.amount ? ` · ₹${o.amount.toLocaleString("en-IN")}` : ""}
            </div>
            {(o.place || o.items) && <div className="small">{[o.place, o.items].filter(Boolean).join(" · ")}</div>}
            <div className="secondary small">{o.ask ? `Khaana mangwaya tha? · ${when(o.at)}` : [when(o.at), o.via?.map((v) => SEEN_BY[v]).join(" + ")].filter(Boolean).join(" · ")}</div>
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
