import { getGiftPacket, restoreGift, unlockGift } from "./gift-access.js?v=5";
import { playLockSound, prepareLockAudio } from "./lock-sounds.js";

const find = (id) => document.getElementById(id);
const opening = find("envelope");
const letter = find("letter");
const music = find("soundtrack");
const yearOfAdvent = 2026;
const lastDay = 24;
const lima = new Intl.DateTimeFormat("en", {
  timeZone: "America/Lima",
  year: "numeric",
  month: "numeric",
  day: "numeric",
});
const chapters = ["Primeras luces", "Noches de invierno", "A la luz de la luna", "Camino a Nochebuena"];
const motifs = { moon: "☾", spiral: "❧", heart: "♥", snowflake: "✻", batbow: "✧", lantern: "☼", star: "✦", rose: "❦" };
const keyParams = new URLSearchParams(location.hash.slice(1));
const preview = keyParams.get("vista") === "24";
const linkToken = keyParams.get("k");
const linkedDay = Number(new URLSearchParams(location.search).get("abrir"));
const storageName = "diciembre-contigo-2026";
const doors = new Map();
let bundle;
let opened = new Set();
let activeDay;
let lastTrigger;
let toastTimer;

function readProgress() {
  if (preview) return;
  try {
    const progress = JSON.parse(localStorage.getItem(storageName));
    if (Array.isArray(progress?.opened)) opened = new Set(progress.opened);
  } catch {
    // El calendario también funciona con almacenamiento desactivado.
  }
}

function saveProgress() {
  if (preview) return;
  try {
    localStorage.setItem(storageName, JSON.stringify({ opened: [...opened] }));
  } catch {
    // Se conserva el progreso mientras la página permanece abierta.
  }
}

function adventDate() {
  const date = Object.fromEntries(lima.formatToParts(new Date()).map(({ type, value }) => [type, Number(value)]));
  if (date.year < yearOfAdvent || (date.year === yearOfAdvent && date.month < 12)) return { available: 0, today: 0 };
  if (date.year > yearOfAdvent || date.day > lastDay) return { available: lastDay, today: 0 };
  return { available: date.day, today: date.day };
}

function availableOn(day) {
  return day >= 1 && day <= lastDay && (preview || day <= adventDate().available);
}

function sprinkleSnow() {
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const layer = document.querySelector(".snow");
  for (let i = 0; i < 27; i += 1) {
    const flake = document.createElement("i");
    flake.style.setProperty("--x", `${(i * 29) % 103}%`);
    flake.style.setProperty("--size", `${i % 7 === 0 ? 4 : 2}px`);
    flake.style.setProperty("--speed", `${14 + (i % 9) * 3}s`);
    flake.style.setProperty("--delay", `-${(i * 9) % 38}s`);
    flake.style.setProperty("--drift", `${(i % 5) * 17 - 28}px`);
    flake.style.setProperty("--opacity", String(0.25 + (i % 4) * 0.12));
    layer.append(flake);
  }
}

function makeDoor(day) {
  const button = document.createElement("button");
  button.className = "door";
  button.type = "button";
  button.dataset.day = String(day);
  const symbol = document.createElement("span");
  symbol.className = "door-symbol";
  symbol.setAttribute("aria-hidden", "true");
  const number = document.createElement("span");
  number.className = "door-number";
  number.textContent = String(day).padStart(2, "0");
  const marker = document.createElement("span");
  marker.className = "door-marker";
  marker.setAttribute("aria-hidden", "true");
  button.append(symbol, number, marker);
  button.addEventListener("click", () => {
    if (!availableOn(day)) {
      showToast(`Esta puerta abre el ${day} de diciembre.`);
      return;
    }
    lastTrigger = button;
    showLetter(day);
  });
  doors.set(day, { button, symbol, marker });
  return button;
}

function makeCalendar() {
  const calendar = find("chapters");
  chapters.forEach((name, index) => {
    const chapter = document.createElement("section");
    chapter.className = "chapter";
    const heading = document.createElement("h3");
    heading.className = "chapter-heading";
    heading.textContent = name;
    const row = document.createElement("div");
    row.className = "doors";
    for (let day = index * 6 + 1; day <= (index + 1) * 6; day += 1) row.append(makeDoor(day));
    chapter.append(heading, row);
    calendar.append(chapter);
  });
  refreshCalendar();
}

function refreshCalendar() {
  const { available, today } = adventDate();
  const read = [...opened].filter((day) => day >= 1 && day <= (preview ? lastDay : available)).length;
  find("progress-text").textContent = preview
    ? `Vista previa · ${read} de ${lastDay} cartas`
    : available === 0
      ? "La primera carta abre el 1 de diciembre"
      : `${read} de ${lastDay} cartas abiertas`;
  find("progress-fill").style.width = `${read / lastDay * 100}%`;
  doors.forEach(({ button, symbol, marker }, day) => {
    const unlocked = preview || day <= available;
    const isOpened = unlocked && opened.has(day);
    const isToday = unlocked && !preview && day === today;
    button.dataset.status = isOpened ? "opened" : isToday ? "today" : unlocked ? "ready" : "locked";
    symbol.textContent = isOpened ? motifs[bundle.cards[day - 1].icono] || "✦" : day === lastDay ? "✦" : unlocked ? "✧" : "◇";
    marker.textContent = isToday ? "Hoy" : isOpened ? "Leída" : unlocked ? "Abrir" : day === lastDay ? "Víspera" : "";
    const label = isOpened ? "carta leída" : isToday ? "carta de hoy" : unlocked ? "disponible" : "cerrada";
    button.setAttribute("aria-label", `${day} de diciembre, ${label}`);
  });
}

function showToast(message) {
  const toast = find("toast");
  toast.hidden = false;
  toast.textContent = message;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { toast.hidden = true; }, 2600);
}

function renderSurprise(card) {
  find("surprise-title").textContent = card.sorpresa;
  const actions = find("surprise-actions");
  const result = find("surprise-result");
  result.textContent = "";
  actions.replaceChildren(...card.opciones.map(({ label, response }) => {
    const choice = document.createElement("button");
    choice.type = "button";
    choice.textContent = label;
    choice.setAttribute("aria-pressed", "false");
    choice.setAttribute("aria-controls", "surprise-result");
    choice.addEventListener("click", () => {
      for (const item of actions.children) item.setAttribute("aria-pressed", String(item === choice));
      result.textContent = response;
    });
    return choice;
  }));
}

function showLetter(day) {
  if (!availableOn(day)) return;
  const card = bundle.cards[day - 1];
  activeDay = day;
  opened.add(day);
  saveProgress();
  refreshCalendar();
  find("letter-date").textContent = `Carta ${String(day).padStart(2, "0")} · ${day} de diciembre`;
  find("letter-motif").textContent = motifs[card.icono] || "✦";
  find("letter-title").textContent = card.titulo;
  find("letter-greeting").textContent = card.saludo;
  find("letter-body").textContent = card.mensaje;
  find("letter-signature").textContent = bundle.from;
  find("detail-title").textContent = card.detalle.poema ? "Un poema para ti" : "Algo que me gusta de ti";
  find("detail-text").textContent = card.detalle.texto;
  find("previous-letter").disabled = !availableOn(day - 1);
  find("next-letter").disabled = !availableOn(day + 1);
  renderSurprise(card);
  if (!letter.open) letter.showModal();
  letter.scrollTop = 0;
  letter.querySelector(".close-button").focus({ preventScroll: true });
}

function renderMusic() {
  find("music").setAttribute("aria-pressed", String(!music.paused));
  find("music-label").textContent = music.paused ? "Música" : "Pausar";
}

function enterCalendar() {
  opening.close();
  find("calendario").hidden = false;
  find("footer").hidden = false;
  find("nav-calendar").hidden = false;
  refreshCalendar();
  find("calendar-title").focus({ preventScroll: true });
  find("calendario").scrollIntoView({ block: "start" });
}

function enableGift() {
  readProgress();
  find("lock-panel").hidden = true;
  document.querySelector(".hero").classList.remove("is-locked");
  find("intro").hidden = false;
  find("intro").textContent = `Para ${bundle.to}. Una puerta por día, del primer muak hasta Nochebuena.`;
  find("envelope-title").textContent = `Para ${bundle.to}`;
  find("envelope-signature").textContent = `Con cariño, ${bundle.from}`;
  find("footer-signature").textContent = `${bundle.from} · Navidad 2026`;
  find("open-envelope").hidden = false;
  if (bundle.music) {
    music.src = bundle.music;
    find("music").hidden = false;
  }
  makeCalendar();

  find("open-envelope").addEventListener("click", () => opening.showModal());
  find("enter-calendar").addEventListener("click", enterCalendar);
  find("previous-letter").addEventListener("click", () => showLetter(activeDay - 1));
  find("next-letter").addEventListener("click", () => showLetter(activeDay + 1));
  letter.addEventListener("close", () => lastTrigger?.focus({ preventScroll: true }));
  find("music").addEventListener("click", async () => {
    try {
      if (music.paused) await music.play();
      else music.pause();
    } catch {
      showToast("La música todavía no se pudo cargar.");
    }
  });
  music.addEventListener("play", renderMusic);
  music.addEventListener("pause", renderMusic);
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden) refreshCalendar();
  });

  if (!Number.isInteger(linkedDay) || !availableOn(linkedDay)) return false;
  enterCalendar();
  lastTrigger = doors.get(linkedDay).button;
  showLetter(linkedDay);
  return true;
}

function lockDelay(time) {
  const reduceMotion = matchMedia("(prefers-reduced-motion: reduce)").matches;
  return new Promise((resolve) => setTimeout(resolve, reduceMotion ? 40 : time));
}

function validToken(token) {
  return /^[A-Za-z0-9_-]{43}$/.test(token ?? "");
}

function tokenFromPastedLink(value) {
  try {
    const pasted = new URL(value.trim());
    const page = new URL(location.href);
    if (pasted.origin === page.origin && pasted.pathname === page.pathname) {
      const token = new URLSearchParams(pasted.hash.slice(1)).get("k");
      if (validToken(token)) return token;
    }
  } catch {
    // El contenido pegado se interpreta localmente.
  }
}

function bindLock(packet) {
  const panel = find("lock-panel");
  const form = find("unlock-form");
  const input = find("anniversary");
  const button = find("unlock-button");
  const status = find("access-status");
  const recovery = find("link-recovery");
  const pastedLink = find("gift-link");
  recovery.hidden = validToken(linkToken);
  if (!recovery.hidden) {
    status.textContent = "El enlace llegó incompleto. Puedes pegarlo abajo y escribir la fecha.";
  }
  button.disabled = false;
  input.addEventListener("input", () => {
    input.removeAttribute("aria-invalid");
    if (panel.dataset.lock === "wrong") {
      panel.dataset.lock = "closed";
      status.textContent = "";
    }
    void prepareLockAudio();
    playLockSound("tick");
  });

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (button.disabled) return;
    void prepareLockAudio();
    const date = input.value.replace(/\D/g, "");
    if (date.length !== 8) {
      input.setAttribute("aria-invalid", "true");
      status.textContent = "Escribe el día, el mes y el año completos.";
      input.focus();
      return;
    }
    const token = validToken(linkToken) ? linkToken : tokenFromPastedLink(pastedLink.value);
    if (!token) {
      status.textContent = "Copia el enlace del mensaje original y pégalo completo para abrir el candado.";
      pastedLink.focus();
      return;
    }

    panel.dataset.lock = "turning";
    status.textContent = "Girando la cerradura…";
    button.disabled = true;
    input.readOnly = true;
    playLockSound("turn");

    try {
      [bundle] = await Promise.all([unlockGift(packet, token, date), lockDelay(510)]);
      if (!bundle) {
        panel.dataset.lock = "wrong";
        input.setAttribute("aria-invalid", "true");
        status.textContent = "El candado sigue cerrado. Acuérdate de ese día y prueba otra vez.";
        playLockSound("wrong");
        input.focus();
        return;
      }
      input.value = "";
      pastedLink.value = "";
      panel.dataset.lock = "open";
      status.textContent = "Candado abierto. Este regalo es para ti.";
      playLockSound("open");
      await lockDelay(1120);
      if (!enableGift()) opening.showModal();
    } catch {
      panel.dataset.lock = "closed";
      status.textContent = "No pudimos abrir el candado. Inténtalo de nuevo.";
    } finally {
      button.disabled = false;
      input.readOnly = false;
    }
  });
}

// Los anclajes de navegación no deben reemplazar la clave del enlace.
document.querySelectorAll(".masthead a").forEach((anchor) => {
  anchor.addEventListener("click", (event) => {
    event.preventDefault();
    document.querySelector(anchor.getAttribute("href")).scrollIntoView({ block: "start" });
  });
});

sprinkleSnow();
try {
  const packet = await getGiftPacket();
  bundle = await restoreGift(packet);
  if (bundle) {
    enableGift();
  } else if (globalThis.crypto?.subtle) {
    bindLock(packet);
  } else {
    find("access-status").textContent = "Para abrir el candado, copia el enlace completo y ábrelo en Chrome o Safari.";
  }
} catch {
  find("access-status").textContent = "No se pudo cargar el regalo. Recarga la página o abre el enlace completo en Chrome o Safari.";
}

