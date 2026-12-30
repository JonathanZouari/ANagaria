// The customer's own approval, asked before the browser's. Without it the camera is never touched.
// The approval is remembered on this device and can be withdrawn at any time. It never turns the camera on by itself.
import { modal } from "./ui.js";

const KEY = "hands-consent";
const read = () => { try { return localStorage.getItem(KEY) === "yes"; } catch { return false; } };
const write = (yes) => { try { yes ? localStorage.setItem(KEY, "yes") : localStorage.removeItem(KEY); } catch { /* asked again next time */ } };

const MOVES = `<ul class="hand-moves">
  <li><strong>אצבע מורה:</strong> הארון מסתובב עם האצבע.</li>
  <li><strong>אגודל ואצבע:</strong> הרחקה ביניהם מקרבת את הארון, וקירוב מרחיק אותו.</li>
  <li><strong>אגרוף ואז יד פתוחה:</strong> פותח את הדלתות. פעם שנייה פותחת את המגירות.</li>
  <li><strong>יד פתוחה ואז אגרוף, להחזיק כשנייה:</strong> סוגר את המגירות, ובפעם הבאה את הדלתות.</li></ul>`;
const PRIVACY = `<p>התמונה מעובדת בדפדפן שלכם. היא לא נשלחת ולא נשמרת. המצלמה נכבית בלחיצה על "שליטה בידיים" או במעבר לכרטיסייה אחרת.</p>`;

/** Resolves true when the customer agrees, now or on an earlier visit. */
export async function handConsent() {
  if (read()) return true;
  const yes = await modal(`<h2>להפעיל את המצלמה?</h2><p>כדי להזיז את הארון בתנועות ידיים, צריך לראות את היד במצלמה.</p>${MOVES}${PRIVACY}
    <p>האישור יישמר במכשיר הזה, ואפשר לבטל אותו בכל רגע. אחריו גם הדפדפן יבקש אישור.</p>
    <div class="hand-actions"><button class="btn primary" type="button" data-yes>אישור והפעלת המצלמה</button>
      <button class="btn" type="button" data-no>לא עכשיו</button></div>`, (el, close) => {
    el.querySelector("[data-yes]").onclick = () => close(true);
    el.querySelector("[data-no]").onclick = () => close(false);
  });
  if (yes) write(true);
  return Boolean(yes);
}

/** The explanation again, with a way to withdraw. Resolves true when the approval was withdrawn. */
export async function handHelp() {
  const gone = await modal(`<h2>תנועות הידיים</h2>${MOVES}${PRIVACY}
    <div class="hand-actions"><button class="btn primary" type="button" data-close>הבנתי</button>
      <button class="btn" type="button" data-withdraw>ביטול האישור וכיבוי המצלמה</button></div>`, (el, close) => {
    el.querySelector("[data-close]").onclick = () => close(false);
    el.querySelector("[data-withdraw]").onclick = () => close(true);
  });
  if (gone) write(false);
  return Boolean(gone);
}
