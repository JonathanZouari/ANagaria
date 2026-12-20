import { he } from "./strings.he.js";
import { api } from "./api.js";
import { esc, toast } from "./ui.js";

// The photo stays in memory until the customer explicitly requests analysis.
export function createWallPhoto(hooks) {
  let file = null, url = null, proposal = null, busy = false;
  let container;
  function clear() {
    if (url) URL.revokeObjectURL(url);
    file = url = proposal = null;
  }
  function render() {
    if (!container) return;
    const fields = [["width", (he("wall_photo_js_0382"))], ["height", (he("panel_js_0296"))], ["depth", (he("panel_js_0297"))]];
    container.innerHTML = `
      <label class="btn sm" for="wall-file">${he("wall_photo_js_0397")}</label>
      <input id="wall-file" type="file" accept="image/jpeg,image/png,image/webp,image/heic,image/heif" class="sr-only" ${busy ? "disabled" : ""}>
      ${file ? `<img class="wall-preview" src="${esc(url)}" alt="${he("wall_photo_js_0385")}">
        <p class="small">${he("wall_photo_js_0386")}Claude ${he("wall_photo_js_0387")}</p>
        <button class="btn sm" type="button" data-analyze ${busy ? "disabled" : ""}>${busy ? (he("wall_photo_js_0383")) : (he("wall_photo_js_0384"))}</button>
        <button class="btn sm" type="button" data-clear ${busy ? "disabled" : ""}>${he("wall_photo_js_0388")}</button>` : ""}
      ${proposal ? `<form class="photo-proposal">
        ${proposal.demo ? ("<p role=\"status\"><strong>"+he("wall_photo_js_0389")+"· "+he("wall_photo_js_0390")+"AI</strong></p>") : ""}
        <p><strong>${he("wall_photo_js_0392")}</strong> ${he("wall_photo_js_0393")}</p>
        <p>${esc(proposal.reason)}</p>
        ${fields.map(([key, label]) => {
          const [lo, hi] = hooks.constraints()[key];
          return `<label>${label} ${he("wall_photo_js_0391")}<input type="number" name="${key}_cm" step="0.1"
            min="${lo / 10}" max="${hi / 10}" required value="${esc(String(proposal.estimate[key + "_cm"] ?? ""))}"></label>`;
        }).join("")}
        <label>${he("wall_photo_js_0394")}<select name="material"><option value="">${he("wall_photo_js_0395")}</option>
          ${hooks.materials().map((m) => `<option value="${esc(m.code)}" ${m.code === proposal.material ? "selected" : ""}>${esc(m.name)}</option>`).join("")}
        </select></label>
        <button class="btn primary sm" ${busy ? "disabled" : ""}>${he("wall_photo_js_0396")}</button>
      </form>` : ""}
    `;
    container.querySelector("#wall-file").onchange = (e) => {
      const selected = e.target.files[0];
      if (!selected) return;
      if (selected.size > 15 * 1024 * 1024 || !/^image\/(jpeg|png|webp|heic|heif)$/i.test(selected.type)) {
        toast((he("wall_photo_js_0398"))); return;
      }
      clear(); file = selected; url = URL.createObjectURL(file); render();
    };
    const analyze = container.querySelector("[data-analyze]");
    if (analyze) analyze.onclick = analyzePhoto;
    const remove = container.querySelector("[data-clear]");
    if (remove) remove.onclick = () => { clear(); render(); };
    const form = container.querySelector("form");
    if (form) form.onsubmit = async (e) => {
      e.preventDefault();
      const values = Object.fromEntries(new FormData(form));
      for (const key of ["width_cm", "height_cm", "depth_cm"]) values[key] = Number(values[key]);
      busy = true;
      try {
        await hooks.beforeSend();
        await hooks.applyPhoto(values);
        clear();
      } catch (err) { toast(err.message || (he("wall_photo_js_0399"))); }
      finally { busy = false; render(); }
    };
  }
  async function analyzePhoto() {
    if (!file || busy) return;
    busy = true; proposal = null; render();
    try {
      const image = new Image();
      image.src = url;
      await image.decode();
      const scale = Math.min(1, 1600 / Math.max(image.naturalWidth, image.naturalHeight));
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
      canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
      canvas.getContext("2d").drawImage(image, 0, 0, canvas.width, canvas.height);
      const encoded = canvas.toDataURL("image/jpeg", 0.85).split(",")[1];
      await hooks.beforeSend();
      const conf = hooks.getConfig();
      proposal = await api("/agent/wall-photo", { method: "POST", configId: conf.id,
        body: { config_id: conf.id, image: encoded } });
    } catch (err) { toast(err.message || (he("wall_photo_js_0400"))); }
    finally { busy = false; render(); }
  }
  return { mount(element) { container = element; render(); } };
}
