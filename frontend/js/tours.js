// Guided-tour content. Each page has one intro tour for new users; FEATURES are short tours for users who already took
// that page's intro. Changing a tour's text keeps its id; bump the id (designer-1 → designer-2) only to show it to everyone again.
// A step without sel is a centred bubble. Steps whose element is missing or hidden on the page are skipped.

const AGAIN = { sel: "[data-tour]", title: "רוצים לראות שוב?", text: "הכפתור הזה מפעיל את ההדרכה מחדש בכל דף." };

export const INTROS = {
  home: { id: "home-1", steps: [
    { title: "ברוכים הבאים לנגריה", text: "מעצבים ארון בהתאמה אישית, רואים את המחיר מיד, והנגר מאשר לפני שמשלמים. סיור של חצי דקה." },
    { sel: '.site-head a[href^="designer.html"]', title: "מעצבים מאפס", text: "מכאן נכנסים למעצב ובונים ארון לפי המידות שלכם." },
    { sel: '.site-head a[href="catalog.html"]', title: "או מתחילים מדגם מוכן", text: "בקטלוג יש ארונות מוכנים. אפשר להזמין אותם כמו שהם או לשנות." },
    { sel: '.site-head a[href="account.html"]', title: "האזור האישי", text: "כאן נמצאים העיצובים ששמרתם וההזמנות שלכם." },
    { sel: ".site-head [data-a11y]", title: "נגישות", text: "הגדלת טקסט, ניגודיות גבוהה ועצירת אנימציות." },
    AGAIN,
  ] },
  start: { id: "start-1", steps: [
    { sel: ".paths .grid3", title: "שלוש דרכים להתחיל", text: "דגם מוכן כמו שהוא, דגם מוכן עם שינויים, או עיצוב מאפס." },
    { sel: "#how", title: "מה קורה אחרי ששולחים", text: "הנגר בודק את העיצוב, מאשר או מציע תיקון, ורק אז מגיע קישור לתשלום." },
    { sel: ".hero-cta", title: "מוכנים?", text: "מכאן נכנסים ישר למעצב או לקטלוג." },
    AGAIN,
  ] },
  catalog: { id: "catalog-1", steps: [
    { sel: "#filters", title: "סינון", text: "מסננים לפי סוג הארון, המידות והמחיר." },
    { sel: "#sort", title: "מיון", text: "ממיינים לפי המלצה או לפי מחיר." },
    { sel: "#results > :first-child", title: "דגם בקטלוג", text: "כל דגם מציג מידות ומחיר. אפשר להזמין אותו כמו שהוא, או לפתוח אותו במעצב ולשנות." },
    AGAIN,
  ] },
  account: { id: "account-1", steps: [
    { sel: "main h1", title: "האזור האישי", text: "כאן תמצאו את העיצובים ששמרתם ואת ההזמנות שלכם." },
    { sel: ".statusbar", title: "מצב ההזמנה", text: "כל הזמנה עוברת: נשלח, בדיקת הנגר, אישור שלכם, תשלום וייצור." },
    AGAIN,
  ] },
  designer: { id: "designer-1", steps: [
    { sel: "#stepper", title: "ארבעה שלבים", text: "מידות, פנים, חוץ וסיכום. אפשר לחזור לכל שלב בכל רגע." },
    { sel: "#panel", title: "כאן משנים את הארון", text: "כל שינוי כאן מעדכן מיד את הארון ואת המחיר." },
    { sel: ".stage", title: "הארון בתלת־ממד", text: "גוררים כדי לסובב, או משתמשים בחיצים במקלדת. לחיצה על תא בוחרת אותו לעריכה." },
    { sel: "#price", title: "המחיר", text: "המחיר מחושב לפי המחירון של הנגר ומתעדכן עם כל שינוי." },
    { sel: "#head-actions", title: "שמירה", text: "העיצוב נשמר כטיוטה. כאן שומרים אותו באזור האישי." },
    AGAIN,
  ] },
};

// Newest last. Shown once, only to users who took the page's intro before; a new user's intro marks them seen.
export const FEATURES = [
  { id: "designer-a11y-1", page: "designer", steps: [
    { sel: ".d-head [data-a11y]", title: "חדש: הגדרות נגישות", text: "הגדלת טקסט, ניגודיות גבוהה ועצירת אנימציות. ההגדרות נשמרות בדפדפן." },
  ] },
];
