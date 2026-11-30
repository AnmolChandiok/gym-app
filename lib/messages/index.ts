import a from "./team-a.json";
import b from "./team-b.json";
import c from "./team-c.json";
import d from "./team-d.json";
import focus from "./focus.json";

export interface Msg {
  t: string;
  b: string;
  src?: string; // YouTube video ID for coach tips
}

/** All notification copy, by slot. Written for this app; see each team file. */
const BANK: Record<string, Msg[]> = { ...a, ...b, ...c, ...d, ...focus } as Record<string, Msg[]>;
export default BANK;
