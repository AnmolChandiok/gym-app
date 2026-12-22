/**
 * The Google Apps Script he pastes once at script.google.com. It runs on Google's servers every
 * 5 minutes with read-only access to his Gmail, and passes on mails from banks, Zomato and Swiggy.
 * All decisions are made here in the app (mail-rules.ts), so the script never needs an update.
 */
export const SCRIPT_MANIFEST = JSON.stringify(
  {
    timeZone: "Asia/Kolkata",
    runtimeVersion: "V8",
    exceptionLogging: "STACKDRIVER",
    dependencies: { enabledAdvancedServices: [{ userSymbol: "Gmail", serviceId: "gmail", version: "v1" }] },
    oauthScopes: [
      "https://www.googleapis.com/auth/gmail.readonly",
      "https://www.googleapis.com/auth/script.external_request",
      "https://www.googleapis.com/auth/script.scriptapp",
    ],
  },
  null,
  2,
);

export const mailScript = (url: string, key: string) => String.raw`// Gym app: khaane ke order email se pakadta hai. Mail sirf padhta hai; na bhejta hai, na mitata hai.
const APP = "${url}";
const KEY = "${key}";
const FROM = "from:(bank.in OR zomato.com OR swiggy.in OR swiggy.com)";

// Ek baar ye chalao. Phir har 5 minute mein apne aap chalega.
function setup() {
  ScriptApp.requireAllScopes(ScriptApp.AuthMode.FULL); // koi permission chhoot gayi to Google dobara poochhega
  ScriptApp.getProjectTriggers().forEach((t) => ScriptApp.deleteTrigger(t));
  PropertiesService.getScriptProperties().deleteProperty("last");
  check();
  ScriptApp.newTrigger("check").timeBased().everyMinutes(5).create();
}

function check() {
  const store = PropertiesService.getScriptProperties();
  const now = Date.now();
  const last = Number(store.getProperty("last")) || now - 30 * 24 * 3600e3; // pehli baar: pichhle 30 din
  const args = {
    q: FROM + " after:" + Math.floor((last - 20 * 60e3) / 1000), // 20 minute peeche se, taaki der se aaya mail na chhoote
    includeSpamTrash: true, // delete kiya hua mail bhi ginega
    maxResults: 100,
  };
  const ids = [];
  do {
    const r = Gmail.Users.Messages.list("me", args);
    (r.messages || []).forEach((m) => ids.push(m.id));
    args.pageToken = r.nextPageToken;
  } while (args.pageToken && ids.length < 400);
  ids.reverse(); // purana pehle

  let orders = 0;
  for (let i = 0; i === 0 || i < ids.length; i += 10) {
    const res = UrlFetchApp.fetch(APP, {
      method: "post",
      contentType: "application/json",
      headers: { "x-app-key": KEY },
      payload: JSON.stringify({ mails: ids.slice(i, i + 10).map(read) }),
    });
    orders += JSON.parse(res.getContentText()).orders;
  }
  store.setProperty("last", String(now)); // app tak pahunch gaya, tabhi aage badho
  console.log(ids.length + " mail dekhe, " + orders + " khaane ke mile");
}

function read(id) {
  const m = Gmail.Users.Messages.get("me", id, { format: "full" });
  const head = (name) => ((m.payload.headers || []).find((h) => h.name.toLowerCase() === name) || {}).value || "";
  return { id: id, at: Number(m.internalDate), from: head("from"), subject: head("subject"), text: body(m.payload).slice(0, 12000) };
}

function body(part) {
  let s = "";
  const data = part.body && part.body.data;
  if (data && /^text\//.test(part.mimeType)) {
    s = Utilities.newBlob(typeof data === "string" ? Utilities.base64DecodeWebSafe(data) : data).getDataAsString();
    if (part.mimeType === "text/html") {
      s = s
        .replace(/<(style|script|head)\b[\s\S]*?<\/\1>/gi, " ")
        .replace(/<(br|\/p|\/div|\/td|\/tr|\/li|\/h\d)\b[^>]*>/gi, "\n")
        .replace(/<[^>]*>/g, " ");
    }
    s = s.replace(/(&nbsp;|&zwnj;|[^\S\n])+/g, " ").replace(/\s*\n\s*/g, "\n").slice(0, 6000);
  }
  return [s].concat((part.parts || []).map(body)).join("\n");
}
`;
