// Door pictures. Codes and names must match backend/app/fronts.py (backend/tests/test_fronts.py checks this).
// focus: which part stays visible when the wardrobe's proportions crop the picture (0..1 from the left / from the top).
export const FRONT_CATEGORIES = { hero: "גיבורי על", classic: "יצירות קלאסיות", building: "מבנים מפורסמים" };

export const FRONTS = {
  "hero-nova": { name: "נובה, גיבור מקורי", category: "hero", focus: [0.5, 0.35] },
  "great-wave": { name: "הגל הגדול", category: "classic", focus: [0.3, 0.5] },
  "eiffel": { name: "מגדל אייפל", category: "building", focus: [0.5, 0.12] },
};

// The material that moves does not exist yet. Shown wherever a chosen picture is named.
export const FUTURE_NOTE = "הדמיה של חומר עתידי, עוד לא זמין לייצור";

export const frontImage = (code, kind = "") => `img/fronts/${encodeURIComponent(code)}${kind && `-${kind}`}.webp`;
export const frontName = (code) => FRONTS[code]?.name || code;
