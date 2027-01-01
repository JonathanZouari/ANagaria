// "Closet, open!" (task 26): spoken or typed view commands. Pure logic, no DOM, so it can be tested with `node --test`.
// Only a whole sentence is a command: "תפתח דלתות" runs here, "תפתח דלתות הזזה" is a design request for Noa.

const verbs = (...forms) => (objects) => forms.flatMap((verb) => objects.map((o) => (o ? `${verb} ${o}` : verb)));
const DOORS = ["דלתות", "את הדלתות", "את הדלת", "את הארון", "ארון"];
const SELF = ["", "את הארון"];

export const COMMANDS = [
  { id: "open", reply: "הדלתות נפתחות.", phrases: [...verbs("תפתח", "תפתחי", "תפתחו", "פתח", "פתחי", "פתחו")(DOORS), "ארון תיפתח", "ארון תפתח"] },
  { id: "close", reply: "הדלתות נסגרות.", phrases: [...verbs("תסגור", "תסגרי", "תסגרו", "סגור", "סגרי", "סגרו")(DOORS), "ארון תיסגר", "ארון תסגר"] },
  { id: "rotate", reply: "מסתובבים.", phrases: [...verbs("תסתובב", "תסתובבי", "הסתובב", "תסובב", "תסובבי", "סובב", "סובבי")(SELF), "סיבוב"] },
  { id: "zoomIn", reply: "מתקרבים.", phrases: [...verbs("תתקרב", "תתקרבי", "התקרב", "התקרבי", "תקרב", "תקרבי")(SELF), "זום פנימה", "יותר קרוב", "התקרבות"] },
  { id: "zoomOut", reply: "מתרחקים.", phrases: [...verbs("תתרחק", "תתרחקי", "התרחק", "התרחקי", "תרחיק", "תרחיקי")(SELF), "זום החוצה", "יותר רחוק", "התרחקות"] },
  { id: "night", reply: "לילה טוב. האורות בארון דולקים.", phrases: ["לילה", "מצב לילה", "תדליק אורות", "תדליקי אורות", "תדליק את האור", "תדליקי את האור", "הדלק אור"] },
  { id: "day", reply: "בוקר אור.", phrases: ["יום", "מצב יום", "תכבה אורות", "תכבי אורות", "תכבה את האור", "תכבי את האור", "כבה אור"] },
  { id: "fit", reply: "חזרה למרכז.", phrases: [...verbs("תמרכז", "תמרכזי", "מרכז", "מרכזי")(SELF), "מרכוז", "תחזיר למרכז", "תחזירי למרכז"] },
  { id: "show", reply: "ארון, תיפתח! המופע מתחיל.", phrases: ["מופע קסם", "מופע קסמים", "קסם", "תעשה קסם", "תעשי קסם", "תעשה לי קסם", "תעשי לי קסם", "תראה לי קסם", "תראי לי קסם"] },
  { id: "stop", reply: "עוצרים.", phrases: ["עצור", "עצרי", "תעצור", "תעצרי", "סטופ"] },
];

/** Drops vowel marks, punctuation and politeness words around the command. */
export function normalize(text) {
  const words = String(text).replace(/[֑-ׇ]/g, "").replace(/[.,!?;:"'״׳…-]/g, " ").split(/\s+/).filter(Boolean);
  const polite = new Set(["נועה", "בבקשה", "היי"]);
  while (words.length && polite.has(words[0])) words.shift();
  while (words.length && polite.has(words.at(-1))) words.pop();
  return words.join(" ");
}

const LOOKUP = new Map(COMMANDS.flatMap((c) => c.phrases.map((p) => [p, c])));

/** The command the whole sentence means, or null. */
export const parseCommand = (text) => LOOKUP.get(normalize(text)) ?? null;
