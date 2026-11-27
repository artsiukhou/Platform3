// Darwin delay/cancel reason text -> short tag for the board. Used by app.js and the tests.
// First match wins, so order matters.
export const REASON_TAGS = [
  [/person (being )?hit|struck by a train|fatality/i, "person hit by train"],
  [/emergency services/i, "emergency services"],
  [/conductor rail|overhead|power supply|electric/i, "power supply"],
  [/(crew|driver|guard)\b.*\b(delayed|late)/i, "crew delayed"], // "train crew being delayed by service disruption"
  [/shortage of (train )?(crew|drivers?|guards?|staff)|(crew|staff) shortage/i, "crew shortage"],
  [/crew|driver|guard|conductor|staff/i, "crew"],
  [/signal/i, "signals"],
  [/points/i, "points failure"],
  [/level crossing/i, "level crossing"],
  [/door/i, "door fault"],
  [/broken down|fault on (this|a|an|another) train|train fault|defective train/i, "train fault"],
  [/trespass/i, "trespass"],
  [/bridge/i, "bridge strike"],
  [/fire/i, "fire"],
  // \b matters: real texts say "This service…", and "service" contains "ice".
  [/\b(flood\w*|weather|wind|snow|ice|heat|fog|storm\w*|lightning)\b/i, "weather"],
  [/\b(obstruction|objects?|trees?|animals?|livestock)\b/i, "obstruction"],
  [/track|broken rail|rail defect/i, "track fault"],
  [/engineering|overrun/i, "engineering"],
  [/industrial action|strike/i, "industrial action"],
  [/vandal|theft/i, "vandalism"],
  [/police|security|unwell|taken ill|medical|disruptive|incident/i, "incident"],
  [/connecting|connection/i, "connection"],
  [/congestion|late running train|train in front|running late/i, "congestion"],
  [/earlier disruption|disruption/i, "earlier disruption"],
];

export function shortReason(text) {
  if (!text) return "";
  for (const [re, tag] of REASON_TAGS) if (re.test(text)) return tag;
  // Unknown: keywords after "because of" / "by", e.g. "...delayed by a problem at the depot" -> "depot"
  const m = text.match(/(?:because of|by)\s+(.+?)\.?$/i);
  const filler = /^(a|an|the|this|of|at|on|in|with|to|problem|problems|issue|being)$/i;
  const words = (m ? m[1] : text).split(/\s+/).filter((w) => !filler.test(w));
  return words.slice(0, 2).join(" ").toLowerCase() || "see reason";
}
