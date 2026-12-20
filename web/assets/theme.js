// Runs before the page paints: the reader's choice, else the device's theme (followed live while nothing is chosen).
(function () {
  var root = document.documentElement, device = matchMedia("(prefers-color-scheme: light)"), saved = null;
  try { saved = localStorage.getItem("theme"); } catch (e) {}
  window.lotgTheme = function (mode) {
    root.dataset.mode = mode;
    root.classList.toggle("light", mode === "light" || (mode === "system" && device.matches));
  };
  window.lotgTheme(saved === "light" || saved === "dark" ? saved : "system");
  device.addEventListener("change", function () { if (root.dataset.mode === "system") window.lotgTheme("system"); });
})();
