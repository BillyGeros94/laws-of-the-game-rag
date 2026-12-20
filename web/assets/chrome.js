// What every page shares: the theme button: the device's theme, then dark, then light (theme.js has already set the
// theme before paint).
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
