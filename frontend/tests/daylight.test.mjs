import test from "node:test";
import assert from "node:assert/strict";
import { candleAt, clampHour, clock, DAY_END, DAY_START, hourLabel, isNight, lightAt, MOMENTS, moonArc, NOON, PLAY_MS, playHour, sunArc, sunDirection } from "../js/daylight.js";

const hours = Array.from({ length: (DAY_END - DAY_START) * 60 + 1 }, (_, i) => DAY_START + i / 60);

test("בצהריים האור זהה לתאורה הרגילה, בלי צל", () => {
  const { direction: [x, y, z], ...l } = lightAt(NOON);
  assert.ok(Math.abs(x) < 1e-9 && Math.abs(y / z - 4 / 5) < 1e-9);
  assert.deepEqual([l.sun, l.room, l.shadow, l.night, l.tint], [1.6, 1.6, 0, 0, 0]);
  assert.deepEqual([l.sunColor, l.roomColor], [[255, 255, 255], [255, 255, 255]]);
});

test("השמש עוברת מימין לשמאל, והצל מתארך ככל שמתרחקים מהצהריים", () => {
  assert.ok(sunDirection(7)[0] > 0 && sunDirection(18)[0] < 0);
  const length = (h) => { const [x, y, z] = sunDirection(h); return Math.hypot(x, z) / y; };
  for (const [a, b] of [[12, 14], [14, 16], [16, 18], [12, 10], [10, 8], [8, 7]]) assert.ok(length(b) > length(a), `${a} ${b}`);
  hours.forEach((h) => assert.ok(sunDirection(h)[1] > 0.1, "השמש לא מתחת לרצפה"));
});

test("השקיעה זהובה וחזקה מהצהריים, והלילה חשוך", () => {
  const set = lightAt(18), night = lightAt(21);
  assert.ok(set.sun > lightAt(NOON).sun && set.sunColor[0] > set.sunColor[2] + 80);
  assert.ok(Math.abs(night.direction[0]) < 1e-9, "בלילה האור חוזר למרכז");
  assert.deepEqual([night.night, night.shadow, night.room, night.sun], [1, 0, 0.3, 0.22]);
});

test("המעבר חלק: אין קפיצה בין דקה לדקה", () => {
  hours.slice(1).forEach((h, i) => {
    const a = lightAt(hours[i]), b = lightAt(h);
    for (const k of ["sun", "room", "shadow", "night", "tint"]) assert.ok(Math.abs(a[k] - b[k]) < 0.05, `${k} ${h}`);
    for (const k of ["sunColor", "roomColor", "tintColor"]) a[k].forEach((v, c) => assert.ok(Math.abs(v - b[k][c]) < 6, `${k} ${h}`));
    a.direction.forEach((v, c) => assert.ok(Math.abs(v - b.direction[c]) < 0.05));
  });
});

test("יממה אוטומטית: מבוקר עד לילה בעשר שניות", () => {
  assert.equal(PLAY_MS, 10_000);
  assert.deepEqual([playHour(0), playHour(5000), playHour(10_000), playHour(99_999)], [6, 14, 22, 22]);
});

test("שעות: עיגול לרבע שעה, גבולות ותוויות", () => {
  assert.deepEqual([clampHour(3), clampHour(12.1), clampHour(12.2), clampHour(30)], [6, 12, 12.25, 22]);
  assert.equal(clock(6), "06:00");
  assert.equal(hourLabel(18.25), "18:15, שעת הזהב");
  assert.equal(hourLabel(MOMENTS[2][1]), "18:30, שקיעה");
  assert.ok(isNight(MOMENTS[3][1]) && !isNight(MOMENTS[2][1]));
});

test("שמש, ירח ונרות", () => {
  assert.equal(sunArc(21), null);
  assert.equal(moonArc(12), null);
  hours.forEach((h) => { for (const at of [sunArc(h), moonArc(h)]) assert.ok(at === null || Math.abs(at) <= 1); });
  const lit = (h) => Array.from({ length: 14 }, (_, i) => candleAt(h, i, 14)).filter((v) => v > 0.5).length;
  assert.equal(lit(18), 0);
  assert.ok(lit(19.75) > 0 && lit(19.75) < 14);
  assert.equal(lit(21), 14);
});
