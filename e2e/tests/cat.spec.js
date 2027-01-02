// Task 23: a cat sleeps on one of the shelves. Display only.
const { test, expect, axeViolations, openTools } = require("./fixtures");

const cellBtn = (page, at) => page.locator(`[data-act="cell"][data-wall="${at.wall}"][data-cell="${at.cell}"]`);
const pet = (page) => page.getByRole("button", { name: "ליטוף החתול" });
const shot = async (page, name) => { if (process.env.SHOT) { await page.waitForTimeout(250); await page.screenshot({ path: `${process.env.SHOT}/${name}.png` }); } };

/** Open the designer; window.__v is the page's viewer. */
async function open(page, { query = "category=wardrobe&step=2", motion = "reduce" } = {}) {
  await page.emulateMedia({ reducedMotion: motion });
  await page.route("**/js/viewer3d.js", async (route) => {
    const res = await route.fetch(), body = await res.text();
    await route.fulfill({ response: res, body: body.replace("this._bindPointer();", "window.__v = this; this._bindPointer();") });
  });
  await page.goto(`/designer.html?${query}`);
  await page.locator("#panel h1").waitFor();
  return page.evaluate(() => window.__v.catCell);
}
/** A point on the screen where a click meets the cat, or null when it cannot be reached. */
const spot = (page) => page.evaluate(async () => {
  const { Raycaster, Vector2, Box3, Vector3 } = await import("three");
  const v = window.__v, box = new Box3().setFromObject(v.cat.skins.body.mesh, true), ray = new Raycaster(), r = v.renderer.domElement.getBoundingClientRect();
  for (const fx of [0.5, 0.3, 0.7, 0.2, 0.8]) for (const fy of [0.6, 0.4, 0.8]) for (const fz of [0.5, 0.3, 0.7]) {
    const p = new Vector3(box.min.x + (box.max.x - box.min.x) * fx, box.min.y + (box.max.y - box.min.y) * fy, box.min.z + (box.max.z - box.min.z) * fz).project(v.camera);
    ray.setFromCamera(new Vector2(p.x, p.y), v.camera);
    const x = r.left + ((p.x + 1) / 2) * r.width, y = r.top + ((1 - p.y) / 2) * r.height;
    if (v._catAt(ray) && document.elementFromPoint(x, y) === v.renderer.domElement) return { x, y };
  }
  return null;
});
const awake = (page) => page.evaluate(() => window.__v.cat.wake !== null);

test("לחיצה על החתול מעירה אותו, בוחרת את התא שלו ולא משנה עיצוב או מחיר", async ({ page }) => {
  const writes = [];
  page.on("request", (r) => { if (r.method() === "PATCH") writes.push(r.url()); });
  const home = await open(page), price = await page.locator("#price").innerText();
  expect(home).not.toBeNull();
  expect(await page.evaluate(() => window.__v.cat.sparks.visible)).toBe(false);
  await shot(page, "cat-asleep");
  const at = await spot(page);
  await page.mouse.click(at.x, at.y);
  expect(await awake(page)).toBe(true);
  await expect(page.locator(".toast")).toHaveText("מצאתם את החתול! הוא פקח עין");
  await expect(cellBtn(page, home)).toHaveAttribute("aria-pressed", "true");
  await shot(page, "cat-awake");
  await expect.poll(() => awake(page), { timeout: 8000 }).toBe(false);
  await expect(page.locator("#sr-live")).toHaveText("החתול חזר לישון");
  const again = await spot(page);  // the click test must follow the pose
  await page.mouse.click(again.x, again.y);
  expect(await awake(page)).toBe(true);
  expect(writes).toEqual([]);
  expect(await page.locator("#price").innerText()).toBe(price);
});

test("רק מהמקלדת: הכפתור מופיע רק בתא של החתול, והפוקוס נשאר", async ({ page }) => {
  const home = await open(page);
  const cells = await page.locator('[data-act="cell"]').count();
  for (let i = 0; i < cells; i++) {
    await cellBtn(page, { wall: 0, cell: i }).focus();
    await page.keyboard.press("Enter");
    await expect(pet(page)).toHaveCount(i === home.cell ? 1 : 0);
  }
  await cellBtn(page, home).focus();
  await page.keyboard.press("Enter");
  await page.locator("#doors-btn").click();  // behind closed doors: they open first
  await pet(page).focus();
  await page.keyboard.press("Enter");
  expect(await awake(page)).toBe(true);
  await expect(page.locator("#doors-btn")).toHaveText("סגירת דלתות");
  await expect(pet(page)).toBeFocused();
});

test("החתול נעלם עם הבגדים ובמצב קווים, ולא נמצא דרך דלת סגורה", async ({ page }) => {
  const home = await open(page);
  await cellBtn(page, home).click();
  const visible = () => page.evaluate(() => !!window.__v.catCell && window.__v.cat.group.parent !== null);
  await openTools(page);
  await page.locator("#clothes-btn").click();
  expect(await visible()).toBe(false);
  await expect(pet(page)).toHaveCount(0);
  await openTools(page);
  await page.locator("#clothes-btn").click();
  expect(await visible()).toBe(true);
  await page.locator('[data-mode="lines"]').click();
  expect(await visible()).toBe(false);
  await page.locator('[data-mode="wood"]').click();
  const at = await spot(page);
  await page.locator("#doors-btn").click();
  expect(await spot(page)).toBeNull();
  await page.mouse.click(at.x, at.y);
  expect(await awake(page)).toBe(false);
});

test("אותו עיצוב: אותו מקום גם אחרי טעינה מחדש. ארון צפוף: אין חתול", async ({ page }) => {
  await open(page);
  const where = () => page.evaluate(() => { const s = window.__v.catSpot; return s && [s.wall, s.cell, s.shelf, s.x]; });
  const before = await where();
  await page.reload();
  await page.locator("#panel h1").waitFor();
  expect(await where()).toEqual(before);
  await page.locator('[data-act="template"][data-v="shelves"]').click();
  await expect(page.locator('[data-act="cell"]').first()).toContainText("6 מדפים");
  for (let n = 7; n <= 8; n++) for (let i = 0; i < 3; i++) {
    await cellBtn(page, { wall: 0, cell: i }).click();
    await page.locator('[data-act="count"][data-field="shelves"][data-delta="1"]').click();
    await expect(cellBtn(page, { wall: 0, cell: i })).toContainText(`${n} מדפים`);
  }
  expect(await where()).toBeNull();
});

test("בכל תנוחה החתול נשאר בתוך המדף שלו, ובחדר ארונות הוא לא מסתתר בפינה", async ({ page }) => {
  await open(page);
  const bad = await page.evaluate(async () => {
    const { Box3 } = await import("three"), { CAT, poseAt, WAKE_SECONDS } = await import("/js/cat.js"), { Viewer } = await import("/js/viewer3d.js");
    const out = [], cat = window.__v.cat, origin = cat.group.parent;
    cat.group.removeFromParent();
    cat.group.position.set(0, 0, 0);
    for (let t = 0; t <= WAKE_SECONDS; t += 0.1) {
      cat.pose(poseAt(t), 1);
      cat.group.updateMatrixWorld(true);
      const b = new Box3().setFromObject(cat.rig, true);
      if (b.min.y < -0.006 || b.max.y > CAT.h || b.min.x < -CAT.w / 2 || b.max.x > CAT.w / 2 || b.min.z < -CAT.d / 2 || b.max.z > CAT.d / 2 + 0.02) out.push([t, b.min.toArray(), b.max.toArray()]);
    }
    origin.add(cat.group);
    const box = document.createElement("div");
    box.style.cssText = "position:fixed;inset:0;width:400px;height:300px";
    document.body.append(box);
    const viewer = new Viewer(box, { onCellClick() {} });
    viewer.setMaterials([{ code: "oak", color: "#c89b6d", edge: "#8a6238" }]);
    const wall = (width) => ({ width, cells: [{ kind: "shelves", shelves: 4, drawers: 0 }, { kind: "shelves", shelves: 4, drawers: 0 }, { kind: "shelves", shelves: 4, drawers: 0 }] });
    for (let seed = 0; seed < 30; seed++) {
      viewer.update({ category: "walkin", doors: "none", height: 2400, depth: 600, material: "oak", handle: "bar", walls: [wall(3000), wall(1800), wall(1800)] },
        { panel: 18, drawer_height: 200, hang_height: 1000, sliding_panel_max: 1000 }, { cat: seed });
      const { wall: w, x } = viewer.catSpot;
      if (w === 0 && (x - CAT.w / 2 < 0.6 || x + CAT.w / 2 > 2.4)) out.push(`hidden corner ${x}`);
    }
    viewer.update(viewer.data, { panel: 18, drawer_height: 200, hang_height: 1000, sliding_panel_max: 1000 });
    if (viewer.catCell) out.push("a cat without a design number (the shared page)");
    return out;
  });
  expect(bad).toEqual([]);
});

/** Runs in the page: a viewer of its own, 3 cells of 4 shelves. */
const OWN = `(async (over, walls = 1, width = 2400) => {
  const { Viewer } = await import("/js/viewer3d.js"), box = document.createElement("div");
  box.style.cssText = "position:fixed;inset:0;width:600px;height:450px";
  document.body.append(box);
  const viewer = new Viewer(box, { onCellClick() {} }), cell = { kind: "shelves", shelves: 4, drawers: 0 };
  viewer.setMaterials([{ code: "oak", color: "#c89b6d", edge: "#8a6238" }]);
  const data = { category: walls > 1 ? "walkin" : "wardrobe", doors: "none", height: 2400, depth: 600, material: "oak", handle: "bar",
    walls: Array.from({ length: walls }, () => ({ width, cells: [cell, cell, cell] })), ...over };
  return { viewer, show: (cat) => viewer.update(data, { panel: 18, drawer_height: 200, hang_height: 1000, sliding_panel_max: 1000 }, { cat, doorsOpen: true }) };
})`;

test("תמונת השיתוף והמבט ההתחלתי זהים עם חתול ובלעדיו, בכל מדף", async ({ page }) => {
  await open(page);
  const r = await page.evaluate(async (OWN) => {
    const { viewer, show } = await (0, eval)(OWN)({}), look = () => { viewer.fit(); return [viewer.camera.position.toArray().join(), viewer.snapshot(200, 200).toDataURL()]; };
    show(null);
    const plain = look(), bad = [], places = new Set();
    let towels = 0;
    for (let seed = 0; seed < 16; seed++) {
      show(seed);
      viewer.cat.sleep();
      const now = look();
      if (now[0] !== plain[0]) bad.push(`camera ${seed}`);
      if (now[1] !== plain[1]) bad.push(`image ${seed}`);
      if (!viewer.catCell || viewer.catTowels.some((m) => m.visible)) bad.push(`not restored ${seed}`);
      towels += viewer.catTowels.length;
      places.add(`${viewer.catSpot.cell}:${viewer.catSpot.shelf}`);
    }
    return { bad, places: places.size, towels };
  }, OWN);
  expect(r.bad).toEqual([]);
  expect(r.places).toBeGreaterThan(5);
  expect(r.towels).toBeGreaterThan(0);
});

test("דלתות הזזה פתוחות וחדר ארונות: החתול תמיד נראה, או שהכפתור מביא אליו את המבט", async ({ page }) => {
  await open(page);
  const bad = await page.evaluate(async (OWN) => {
    const { Raycaster, Vector3 } = await import("three"), out = [];
    const seen = (v) => {
      v.root.updateMatrixWorld(true);
      return [[0, 0.09], [-0.12, 0.09], [0.12, 0.09], [0, 0.14], [-0.17, 0.06]].some(([x, y]) => {
        const at = v.cat.group.localToWorld(new Vector3(x, y, 0.02));
        return v._catAt(new Raycaster(v.camera.position, at.sub(v.camera.position).normalize()));
      });
    };
    for (const width of [1800, 2700, 3600]) {
      const { viewer, show } = await (0, eval)(OWN)({ doors: "sliding" }, 1, width);
      for (let seed = 0; seed < 20; seed++) {
        show(seed);
        if (viewer.catSpot && !seen(viewer)) out.push(`sliding ${width}, ${seed}, x ${viewer.catSpot.x}`);
      }
      if (!viewer.catSpot) out.push(`sliding ${width}: no cat at all`);
    }
    const { viewer, show } = await (0, eval)(OWN)({}, 3, 2700);
    for (let seed = 0; seed < 20; seed++) {
      show(seed);
      viewer.fit();
      viewer.cat.sleep();
      viewer.petCat({ show: true });
      viewer._stepCat(0.01);
      viewer.camera.lookAt(viewer.controls.target);
      if (!seen(viewer)) out.push(`walk-in ${seed}`);
    }
    return out;
  }, OWN);
  expect(bad).toEqual([]);
});

test("ארון רדוד, מוט תלייה ומגירות: החתול לא נוגע בגב, בחולצות או במדף שמעליו", async ({ page }) => {
  await open(page);
  const bad = await page.evaluate(async (OWN) => {
    const { Box3 } = await import("three"), { poseAt } = await import("/js/cat.js"), out = [];
    for (const kind of ["hang", "combo"]) for (const depth of [350, 600]) {
      const cell = { kind, shelves: 2, drawers: 0 }, { viewer, show } = await (0, eval)(OWN)({ depth, walls: [{ width: 2400, cells: [cell, { ...cell, drawers: 2 }, cell] }] });
      for (let seed = 0; seed < 8; seed++) {
        show(seed);
        if (!viewer.catSpot) { out.push(`${kind} ${depth}: no cat`); break; }
        for (const t of [0, 1.7, 2.8]) {
          viewer.cat.pose(poseAt(t));
          viewer.root.updateMatrixWorld(true);
          const cat = new Box3().setFromObject(viewer.cat.rig, true);
          cat.min.y += 0.008;  // it lies on its own shelf
          viewer.root.traverse((o) => {
            if (!o.isMesh || !o.visible || o === viewer.cat || !(o.userData.solid || viewer.cloth.includes(o.material))) return;
            for (let p = o; p; p = p.parent) if (p === viewer.cat.group) return;
            if (new Box3().setFromObject(o, true).intersectsBox(cat)) out.push(`${kind} ${depth} ${seed} ${t}: touches ${o.geometry.type} at ${o.position.toArray().map((n) => n.toFixed(2))}`);
          });
        }
      }
    }
    return out.slice(0, 6);
  }, OWN);
  expect(bad).toEqual([]);
});

test("גרירה ולחצן ימני לא מעירים אותו, והכפתור עובד גם באמצע ההרכבה", async ({ page }) => {
  const home = await open(page), at = await spot(page);
  await page.mouse.click(at.x, at.y, { button: "right" });
  await page.mouse.move(at.x, at.y);
  await page.mouse.down();
  await page.mouse.move(at.x + 30, at.y, { steps: 4 });
  await page.mouse.up();
  expect(await awake(page)).toBe(false);
  await cellBtn(page, home).click();
  await page.locator("#build-btn").click();
  await pet(page).click();
  expect(await page.evaluate(() => window.__v.assembling)).toBe(false);
  expect(await awake(page)).toBe(true);
});

test("בלילה עין אחת מציצה, ורק כשהקסם דולק", async ({ page }) => {
  await open(page, { motion: "no-preference" });
  const r = await page.evaluate(() => {
    const { cat } = window.__v, look = (peek) => { let open = false; for (let i = 0; i < 80; i++) { cat.step(0.1, { peek }); open ||= cat.eyes[0].open.visible; if (cat.eyes[1].open.visible) return "both"; } return open; };
    return [look(true), look(false)];
  });
  expect(r).toEqual([true, false]);
});

test("עם תנועה: עין אחת, מבט, התמתחות ושינה; בלי תנועה: תמונה אחת ובלי ניצוצות", async ({ page }) => {
  await open(page, { motion: "no-preference" });
  const seen = await page.evaluate(async () => {
    const v = window.__v, out = [];
    for (let i = 0; i < 5; i++) await new Promise(requestAnimationFrame);
    if (v.cat.sparks.visible !== false) out.push("sparks before it was touched");
    v.petCat();
    const until = performance.now() + 7000;
    while (v.cat.wake !== null && performance.now() < until) {
      const w = v.cat.now, k = w.alert > 0.95 ? "alert" : w.stretch > 0.95 ? "stretch" : w.eyes[0] > 0.5 && w.eyes[1] < 0.1 && w.sleep > 0.95 ? "one eye" : null;
      if (k && out.at(-1) !== k) out.push(k);
      if (v.cat.sparks.visible && !out.includes("sparks")) out.unshift("sparks");
      await new Promise(requestAnimationFrame);
    }
    return [...out, v.cat.wake === null ? "asleep" : "awake"];
  });
  expect(seen).toEqual(["sparks", "one eye", "alert", "stretch", "asleep"]);
  await page.emulateMedia({ reducedMotion: "reduce" });
  const still = await page.evaluate(async () => {
    const v = window.__v, poses = new Set();
    v.petCat();
    let sparks = false;
    for (let i = 0; i < 30; i++) { await new Promise(requestAnimationFrame); poses.add(JSON.stringify(v.cat.now)); sparks ||= v.cat.sparks.visible; }
    return { poses: poses.size, sparks };
  });
  expect(still.poses).toBeLessThanOrEqual(2);
  expect(still.sparks).toBe(false);
});

test("גם בלי קסם יש חתול, אבל בלי ניצוצות; ההעדפה נשמרת", async ({ page }) => {
  await open(page, { motion: "no-preference" });
  await openTools(page);
  await page.locator("#spark-btn").click();
  await page.reload();
  await expect(page.locator("#spark-btn")).toHaveAttribute("aria-pressed", "false");
  const r = await page.evaluate(async () => {
    window.__v.petCat();
    for (let i = 0; i < 12; i++) await new Promise(requestAnimationFrame);
    return [window.__v.cat.wake !== null, window.__v.cat.sparks.visible];
  });
  expect(r).toEqual([true, false]);
});

for (const colorScheme of ["light", "dark"]) {
  test(`axe: התא של החתול (${colorScheme})`, async ({ page }) => {
    const home = await open(page);
    await page.emulateMedia({ colorScheme, reducedMotion: "reduce" });
    await cellBtn(page, home).click();
    await page.locator("#light-btn").click();
    await pet(page).click();
    await shot(page, `cat-axe-${colorScheme}`);
    expect(await axeViolations(page)).toEqual([]);
  });
}
