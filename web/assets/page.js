// The Laws, How and 404 pages: the theme button, and the drawn calls (each plays when it scrolls into view;
// a tap replays it).
import "./chrome.js";
import { LINES, sceneFor, playScene } from "./pitch.js";
import { factScene } from "./facts.js";
import { escapeHtml, cardOf } from "./render.js";

const figures = [...document.querySelectorAll("figure.scene[data-family]")];

function sceneOf(fig) {
  if (fig.dataset.family === "fact") return factScene(fig.dataset.call);
  const scene = sceneFor({ family: fig.dataset.family, call: fig.dataset.call });
  if (!scene) return null;
  const label = fig.dataset.label;   // the 404 page names its own ball
  return label ? { ...scene, labels: scene.labels.slice(0, 1).map((l) => ({ ...l, text: label })) } : scene;
}

// playScene rewrites the figure's content, which restarts its CSS animations
function play(fig) {
  if (!playScene(fig, sceneOf(fig))) (fig.closest(".sfig") || fig).hidden = true;
}

for (const fig of figures) {
  fig.querySelector("g.lines").innerHTML = LINES;
  const card = cardOf(fig.dataset.family, fig.dataset.call);
  fig.querySelector(".tag.call").innerHTML =
    `${card ? `<i class="card tiny ${card}" aria-hidden="true"></i>` : ""}${escapeHtml(fig.dataset.call)}`;
  fig.addEventListener("click", () => play(fig));
}

if ("IntersectionObserver" in window) {
  const seen = new IntersectionObserver((entries) => {
    for (const entry of entries) {
      if (!entry.isIntersecting) continue;
      seen.unobserve(entry.target);
      play(entry.target);
    }
  }, { threshold: 0.35 });
  figures.forEach((fig) => seen.observe(fig));
} else {
  figures.forEach(play);
}
