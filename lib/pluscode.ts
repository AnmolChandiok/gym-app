/**
 * Google Plus Codes (Open Location Code) → latitude/longitude, no internet needed.
 * Accepts full codes ("7JWVJ4W8+CR") and short codes with a place ("J4W8+CR Delhi"):
 * short codes are completed using a nearby reference point (Delhi by default).
 */
const ALPHABET = "23456789CFGHJMPQRVWX";
const DELHI = { lat: 28.6448, lng: 77.1167 };

function decodeFull(code: string) {
  const clean = code.replace("+", "").replace(/0+$/, "");
  let lat = -90;
  let lng = -180;
  let res = 400;
  let i = 0;
  // Pairs: 20° → 1° → 0.05° → 0.0025° → 0.000125°
  for (; i < Math.min(clean.length, 10); i += 2) {
    res /= 20;
    lat += ALPHABET.indexOf(clean[i]) * res;
    lng += ALPHABET.indexOf(clean[i + 1]) * res;
  }
  let latRes = res;
  let lngRes = res;
  // Grid digits after the 10th: 5 rows × 4 columns.
  for (; i < clean.length; i++) {
    latRes /= 5;
    lngRes /= 4;
    const d = ALPHABET.indexOf(clean[i]);
    lat += Math.floor(d / 4) * latRes;
    lng += (d % 4) * lngRes;
  }
  return { lat: lat + latRes / 2, lng: lng + lngRes / 2 };
}

/** Returns {lat, lng} or null if the text isn't a Plus Code. */
export function decodePlusCode(input: string, ref = DELHI): { lat: number; lng: number } | null {
  const m = /([23456789CFGHJMPQRVWX]{2,8}\+[23456789CFGHJMPQRVWX]{0,3})/i.exec(input.toUpperCase());
  if (!m) return null;
  let code = m[1];
  const sep = code.indexOf("+");
  if (sep > 8 || sep % 2 === 1) return null;
  if (sep < 8) {
    // Short code: borrow the leading digits from the reference point, then pick the nearest match.
    const pad = 8 - sep;
    const res = Math.pow(20, 2 - pad / 2); // degrees covered by the missing digits
    const refCode = encodePrefix(ref.lat, ref.lng, pad);
    code = refCode + code;
    const d = decodeFull(code);
    const half = res / 2;
    if (ref.lat + half < d.lat && d.lat - res >= -90) d.lat -= res;
    else if (ref.lat - half > d.lat && d.lat + res <= 90) d.lat += res;
    if (ref.lng + half < d.lng) d.lng -= res;
    else if (ref.lng - half > d.lng) d.lng += res;
    return round(d);
  }
  return round(decodeFull(code));
}

function encodePrefix(lat: number, lng: number, digits: number) {
  let la = lat + 90;
  let ln = lng + 180;
  let res = 400;
  let out = "";
  for (let i = 0; i < digits; i += 2) {
    res /= 20;
    const a = Math.floor(la / res);
    const b = Math.floor(ln / res);
    out += ALPHABET[a] + ALPHABET[b];
    la -= a * res;
    ln -= b * res;
  }
  return out;
}

const round = (p: { lat: number; lng: number }) => ({ lat: Math.round(p.lat * 1e6) / 1e6, lng: Math.round(p.lng * 1e6) / 1e6 });
