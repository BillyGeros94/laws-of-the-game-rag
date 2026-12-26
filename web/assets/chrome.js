// What every page shares: the menu on narrow screens, and the theme button: the device's theme, then dark, then light
// (theme.js has already set the theme before paint).
const menuBtn = document.querySelector(".menu"), menu = document.getElementById("nav");
if (menuBtn && menu) {
  const open = (yes) => menuBtn.setAttribute("aria-expanded", String(yes)), isOpen = () => menuBtn.getAttribute("aria-expanded") === "true";
  menuBtn.addEventListener("click", () => open(!isOpen()));
  document.addEventListener("click", (e) => { if (isOpen() && !menuBtn.contains(e.target) && !menu.contains(e.target)) open(false); });
  document.addEventListener("keydown", (e) => { if (e.key === "Escape" && isOpen()) { open(false); menuBtn.focus(); } });
  menu.addEventListener("focusout", (e) => { if (e.relatedTarget && e.relatedTarget !== menuBtn && !menu.contains(e.relatedTarget)) open(false); });
  window.addEventListener("pageshow", (e) => { if (e.persisted) open(false); });   // back to a page left with its menu open
}

const themeBtn = document.querySelector(".theme"), MODES = ["system", "dark", "light"];
const mode = () => document.documentElement.dataset.mode;
function syncTheme() { themeBtn.setAttribute("aria-label", `Theme: ${mode() === "system" ? "as the device" : mode()}. Change`); }
if (themeBtn) {
  themeBtn.addEventListener("click", () => {
    const next = MODES[(MODES.indexOf(mode()) + 1) % 3];
    try { if (next === "system") localStorage.removeItem("theme"); else localStorage.setItem("theme", next); } catch {}
    window.lotgTheme(next);
    syncTheme();
  });
  syncTheme();
}
