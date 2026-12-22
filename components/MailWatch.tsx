"use client";

import { useEffect, useState } from "react";

const QUIET_MS = 30 * 60_000; // the script calls every 5 minutes

/** The script's last call, and the newest bank mail about a payment. */
export interface Mail { last: number; bank?: number }
const isAlive = (m: Mail | null) => !!m && Date.now() - m.last < QUIET_MS;
const noBankFor = (m: Mail | null) => (m?.bank && Date.now() - m.bank > 7 * 86_400_000 ? ago(Date.now() - m.bank) : null);

function ago(ms: number) {
  const m = Math.round(ms / 60_000);
  return m < 60 ? `${m} min` : m < 48 * 60 ? `${Math.round(m / 60)} ghante` : `${Math.round(m / 1440)} din`;
}

/** Dashboard → Bahar ka khana → Email check: is the Google script alive, and how to set it up. */
export default function MailWatch({ appKey, mail, onToast, onCheck }: { appKey: string; mail: Mail | null; onToast: (m: string) => void; onCheck: () => Promise<{ mail: Mail | null } | null> }) {
  const [open, setOpen] = useState(false);
  const [files, setFiles] = useState<{ script: string; manifest: string } | null>(null);
  // Loaded before the tap: Safari only allows copying straight from a tap.
  useEffect(() => {
    if (!open || files) return;
    fetch("/api/mail", { headers: { "x-app-key": appKey }, cache: "no-store" })
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then(setFiles)
      .catch(() => onToast("Script load nahi hui. Internet dekh ke dobara kholo."));
  }, [open, files, appKey, onToast]);

  const copy = (text: string | undefined, what: string) =>
    text &&
    navigator.clipboard
      .writeText(text)
      .then(() => onToast(`${what} copy ho gayi`))
      .catch(() => onToast("Copy nahi hua, ek baar phir dabao"));

  const check = async () => {
    const r = await onCheck();
    if (!r) return onToast("Internet nahi mila, dobara dabao");
    if (!isAlive(r.mail)) return onToast("Script se kuch nahi aaya. Step 5 aur 6 dobara karo.");
    if (!r.mail?.bank) return onToast("Script chal rahi hai, par bank ka mail nahi mila. Sahi Gmail hai?");
    const gap = noBankFor(r.mail);
    onToast(gap ? `Script chal rahi hai, par ${gap} se bank ka mail nahi aaya` : "Chal raha hai, bank ke mail mil rahe hain");
  };

  const alive = isAlive(mail);
  return (
    <>
      <div className="row">
        <div className="grow">
          <div>Email check</div>
          <div className={`small ${mail && !alive ? "red" : "secondary"}`}>
            {!mail ? "Set nahi hai. 1 January 2027 se ₹500 tak ke bank SMS band." : alive ? "Chal raha hai" : `Band pada hai, ${ago(Date.now() - mail.last)} se chup`}
          </div>
          {mail && <div className={`small ${noBankFor(mail) ? "red" : "secondary"}`}>{mail.bank ? `Bank ka aakhri payment mail: ${ago(Date.now() - mail.bank)} pehle` : "Bank ka payment mail abhi tak nahi mila"}</div>}
        </div>
        <button className="btn-tinted" aria-expanded={open} onClick={() => setOpen(!open)}>
          {open ? "Chhupao" : alive ? "Steps" : "Set karo"}
        </button>
      </div>
      {open && (
        <div className="setup-steps">
          <ol>
            <li>Ye Dashboard laptop pe kholo, taaki neeche ke do button se copy ho sake.</li>
            <li>
              Usi laptop pe private (incognito) window mein <b>script.google.com</b> kholo. Sirf us Gmail se login karo jisme bank ke mail aate hain. <b>New project</b> dabao.
            </li>
            <li>
              Jo likha hai sab hatao aur script paste karo.
              <button className="btn-tinted wide-btn" disabled={!files} onClick={() => copy(files?.script, "Script")}>Script copy karo</button>
            </li>
            <li>
              Left mein <b>Project Settings</b> → <b>Show &quot;appsscript.json&quot; manifest file in editor</b> pe tick. <b>Editor</b> mein wapas aake <b>appsscript.json</b> kholo, sab hatao aur ye paste karo. Isse script mail sirf padh sakti hai.
              <button className="btn-tinted wide-btn" disabled={!files} onClick={() => copy(files?.manifest, "Permission file")}>Permission file copy karo</button>
            </li>
            <li>
              Dono file save karo. <b>Code.gs</b> kholo, upar <b>setup</b> chuno, <b>Run</b> dabao.
            </li>
            <li>
              Google permission maange to <b>Advanced</b> → <b>Go to Untitled project (unsafe)</b> dabao, phir <b>har permission pe tick</b> karke aage badho. &quot;Unsafe&quot; isliye likhta hai kyunki script aapki apni hai, Google ne check nahi ki.
            </li>
            <li>
              Yahan wapas aake check karo: &quot;Chal raha hai&quot; dikhe aur pichhle 30 din ke order aa jayen.
              <button className="btn-tinted wide-btn" onClick={check}>Check karo</button>
            </li>
          </ol>
        </div>
      )}
    </>
  );
}
