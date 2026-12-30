// Noa's welcome on the home page: "צפו בסרטון" opens the showroom video in the site's dialog, with its text below it.
// The video has burned-in Hebrew captions; the same lines are also text here, for screen readers and for reading.
import { modal } from "./ui.js";

const LINES = [
  ["האישה", "הנה, זאת הנגרייה. זה המקום שסיפרתי לך עליו."],
  ["הבעל", "וואו. נראה מקום רציני."],
  ["נועה", "ברוכים הבאים לנגרייה! אני נועה."],
  ["נועה", "אנחנו מתכננים ובונים ארונות קיר, חדרי ארונות, וכל מה שצריך מעץ לבית."],
  ["הבעל", "היי נועה. אנחנו מחפשים ארון לחדר השינה."],
  ["נועה", "מעולה. בואו נתכנן אותו יחד, ונתחיל מהעץ."],
  ["נועה", "יש לנו אלון טבעי, אגוז אפריקאי ואפור בהיר. לכל עץ יש אופי משלו."],
  ["האישה", "וואו... האגוז הזה פשוט מושלם."],
  ["נועה", "בחירה מצוינת. האגוז האפריקאי ייתן לחדר שלכם חום."],
  ["נועה", "כאן מוט ארוך לתלייה, כאן מדפים, ולמטה מגירות. ומה שלובשים כל יום, בגובה הידיים."],
  ["נועה", "וככה הוא נראה, כשהוא מסודר."],
  ["האישה", "כן. זה בדיוק הארון שחלמנו עליו."],
  ["הבעל", "אנחנו רוצים אותו. סוגרים."],
  ["נועה", "אין בעיה. אני מבצעת לכם הזמנה, ומכניסה אותו לעבודה."],
];

// A phone gets a lighter file (854x480, about a third of the size); the captions are the same.
const PHONE = () => matchMedia("(max-width: 700px)").matches;

document.querySelector("#welcome-video-btn")?.addEventListener("click", () => modal(`
  <h2>נועה מקבלת את פניכם בנגריה</h2>
  <video class="welcome-video" src="video/noa-showroom${PHONE() ? "-phone" : ""}.mp4" poster="img/noa-video-poster.webp" controls playsinline preload="metadata"
         aria-describedby="welcome-lines"></video>
  <details class="welcome-lines" id="welcome-lines"><summary>הטקסט של הסרטון</summary>
    <ol>${LINES.map(([who, line]) => `<li><strong>${who}:</strong> ${line}</li>`).join("")}</ol></details>
  <div class="row"><button class="btn" type="button" data-close>סגירה</button></div>`,
(box, close) => {
  box.classList.add("wide");
  box.querySelector("[data-close]").onclick = () => close(null);  // closing removes the dialog, so the sound stops too
}));
