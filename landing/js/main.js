import { createOrb } from "./orb.js";
import { initAgent } from "./agent.js";

document.getElementById("year").textContent = new Date().getFullYear();

// ---------- Reveal on scroll ----------
const io = new IntersectionObserver((entries) => {
  entries.forEach((e) => {
    if (e.isIntersecting) { e.target.classList.add("in"); io.unobserve(e.target); }
  });
}, { threshold: 0.12, rootMargin: "0px 0px -40px 0px" });
document.querySelectorAll(".reveal").forEach((el, i) => {
  el.style.transitionDelay = `${Math.min((i % 6) * 60, 300)}ms`;
  io.observe(el);
});

// ---------- Count-up numbers ----------
const counters = new IntersectionObserver((entries) => {
  entries.forEach((e) => {
    if (!e.isIntersecting) return;
    counters.unobserve(e.target);
    const end = +e.target.dataset.count, t0 = performance.now();
    const tick = (t) => {
      const k = Math.min((t - t0) / 1200, 1);
      e.target.textContent = Math.round(end * (1 - Math.pow(1 - k, 3)));
      if (k < 1) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
});
if (!matchMedia("(prefers-reduced-motion: reduce)").matches) {
  document.querySelectorAll("[data-count]").forEach((el) => counters.observe(el));
}

// ---------- Active nav link ----------
const links = [...document.querySelectorAll(".nav a")];
const sections = links.map((a) => document.querySelector(a.getAttribute("href")));
const navIO = new IntersectionObserver((entries) => {
  entries.forEach((e) => {
    if (e.isIntersecting) links.forEach((a, i) => a.classList.toggle("active", sections[i] === e.target));
  });
}, { rootMargin: "-45% 0px -50% 0px" });
sections.forEach((s) => s && navIO.observe(s));

// ---------- Agent: orb + chat ----------
const orb = createOrb(document.getElementById("orb"));
const agent = initAgent({ orb });
const agentEl = document.getElementById("agent");
const slot = document.getElementById("agentSlot");
const float = document.getElementById("agentFloat");
const fab = document.getElementById("agentFab");
let heroVisible = true;

function dock() {
  if (agentEl.parentElement !== slot) slot.append(agentEl);
  float.hidden = true;
  fab.classList.toggle("show", !heroVisible);
}
function openFloating() {
  float.append(agentEl);
  float.hidden = false;
  fab.classList.remove("show");
  agent.focus();
}
new IntersectionObserver(([e]) => {
  heroVisible = e.isIntersecting;
  if (heroVisible) dock();
  else if (float.hidden) fab.classList.add("show");
}, { threshold: 0.25 }).observe(slot);

document.querySelectorAll("[data-open-agent]").forEach((b) =>
  b.addEventListener("click", () => {
    if (heroVisible) agent.focus();
    else openFloating();
  })
);
document.querySelectorAll("[data-focus-agent]").forEach((b) =>
  b.addEventListener("click", () => {
    if (innerWidth < 960) slot.scrollIntoView({ behavior: "smooth", block: "center" });
    agent.focus();
  })
);
document.getElementById("agentClose").addEventListener("click", dock);
addEventListener("keydown", (e) => {
  if (e.key === "Escape" && !float.hidden) dock();
});

// ---------- 3D journey: load when it gets close ----------
const journey = document.getElementById("journey");
new IntersectionObserver(([e], obs) => {
  if (!e.isIntersecting) return;
  obs.disconnect();
  import("./journey.js").then((m) => m.initJourney());
}, { rootMargin: "600px 0px" }).observe(journey);
