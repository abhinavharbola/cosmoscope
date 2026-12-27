import { loadApod, loadNeo, loadFlares, getApiKey, setApiKey, clearCache, usesProxy } from "./nasa.js";
import { esc } from "./escape.js";

function safeUrl(u) {
  try {
    const x = new URL(u, location.href);
    if (x.protocol === "http:") x.protocol = "https:";
    return x.protocol === "https:" ? x.href : "#";
  } catch {
    return "#";
  }
}

function picture(a) {
  const link = safeUrl(a.hdurl || a.url);
  const media = a.mediaType === "image" && safeUrl(a.url).startsWith("https://apod.nasa.gov/")
    ? `<img src="${esc(safeUrl(a.url))}" alt="${esc(a.title)}">`
    : "Open media";
  return `<a href="${esc(link)}" target="_blank" rel="noopener">${media}</a>
    <p>${esc(a.title)}</p><p class="dim">${esc(a.copyright || "NASA APOD")}</p>`;
}

function encounters(data) {
  const c = data.closest;
  const summary = c ? `<p>Closest: ${esc(c.name)}, ${c.lunarDistance.toFixed(1)} lunar distances,
    ${c.speedKmS.toFixed(1)} km/s, up to ${Math.round(c.diameterM)} m across.</p>` : "";
  return `<p class="big">${Number(data.count)}</p>${summary}` +
    (data.hazardous ? `<p>${Number(data.hazardous)} flagged potentially hazardous.</p>` : "");
}

function flares(data) {
  const f = data.latest;
  const note = f ? `Latest: ${esc(f.cls)}, ${esc(f.peak.replace("T", " ").replace("Z", " UTC"))}` : "No flares recorded.";
  return `<p class="big">${Number(data.count)}</p><p>${note}</p>`;
}

const feeds = [
  ["Picture of the day", loadApod, picture],
  ["Near-Earth objects", loadNeo, encounters],
  ["Solar flares, 14 days", loadFlares, flares],
];

function message(error) {
  if (error.status === 429) return "Rate limit reached. Try again later.";
  if (error.name === "TimeoutError") return "NASA took too long to respond.";
  if (error.status === 403 && !usesProxy()) return "Check your NASA API key.";
  if (window.navigator.onLine === false) return "Offline. Reconnect to refresh.";
  return "Feed unavailable. Try again later.";
}

export function createDispatch(els) {
  let sequence = 0;
  const sections = feeds.map(([title]) => {
    const panel = document.createElement("section");
    panel.innerHTML = `<h4>${title}</h4><div aria-live="polite"></div>`;
    els.body.appendChild(panel);
    return panel.lastElementChild;
  });

  async function refresh(index, current) {
    const [, request, render] = feeds[index];
    const slot = sections[index];
    slot.textContent = "Loading";
    let retry = false;
    try {
      const { data, day, stale } = await request();
      if (current !== sequence) return;
      const date = data.date || day;
      slot.innerHTML = render(data) + `<p class="dim">${stale ? "Cached · " : ""}${esc(date)}</p>`;
      retry = stale;
      if (request === loadNeo) {
        els.badge.textContent = stale ? "" : String(data.count);
        els.badge.title = "Near-Earth objects · " + date;
      }
    } catch (error) {
      if (current !== sequence) return;
      slot.textContent = message(error);
      retry = true;
    }
    if (retry) {
      const button = document.createElement("button");
      button.className = "ghost";
      button.textContent = "Retry";
      button.onclick = () => refresh(index, current);
      slot.append(document.createElement("br"), button);
    }
  }

  function load() {
    const current = ++sequence;
    els.badge.textContent = "";
    return Promise.all(feeds.map((_, index) => refresh(index, current)));
  }

  if (usesProxy()) els.key.closest(".keyrow").hidden = true;
  else els.key.value = getApiKey() === "DEMO_KEY" ? "" : getApiKey();
  els.save.addEventListener("click", () => {
    if (!setApiKey(els.key.value)) {
      els.key.setCustomValidity("Browser storage is unavailable.");
      els.key.reportValidity();
      return;
    }
    els.key.setCustomValidity("");
    clearCache();
    load();
  });
  els.toggle.addEventListener("click", () => {
    els.panel.hidden = !els.panel.hidden;
    els.toggle.setAttribute("aria-expanded", String(!els.panel.hidden));
    if (!els.panel.hidden) load();
  });
  return { load };
}
