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

// ---------- Detail A: a live "speech signal" plot ----------
const wave = document.getElementById("wave");
if (wave) {
  const NS = "http://www.w3.org/2000/svg";
  const W = 600, H = 160, MID = H / 2, N = 240;
  const el = (tag, attrs) => {
    const n = document.createElementNS(NS, tag);
    for (const k in attrs) n.setAttribute(k, attrs[k]);
    wave.append(n);
    return n;
  };
  // Axis ticks and a dashed zero line, drawn like a plot on the sheet.
  for (let x = 0; x <= W; x += 50) el("line", { x1: x, y1: H, x2: x, y2: H - (x % 150 ? 5 : 10), stroke: "rgba(242,246,255,.55)", "stroke-width": 1, "vector-effect": "non-scaling-stroke" });
  el("line", { x1: 0, y1: MID, x2: W, y2: MID, stroke: "rgba(242,246,255,.3)", "stroke-dasharray": "4 6", "vector-effect": "non-scaling-stroke" });
  const env = el("path", { fill: "none", stroke: "#ff6a4d", "stroke-width": 1.2, "stroke-dasharray": "3 4", "vector-effect": "non-scaling-stroke" });
  const sig = el("path", { fill: "none", stroke: "#f2f6ff", "stroke-width": 1.4, "vector-effect": "non-scaling-stroke" });

  // Speech comes in bursts: words separated by short pauses.
  const envelope = (x, t) => {
    const s = x * 0.045 - t * 1.6;
    const words = Math.max(0, Math.sin(s) * 0.6 + Math.sin(s * 0.37 + 1.3) * 0.5 + 0.15);
    return Math.min(1, words) * 0.85 + 0.04;
  };
  const draw = (t) => {
    let d = "", e = "";
    for (let i = 0; i <= N; i++) {
      const x = (i / N) * W, a = envelope(x, t) * (MID - 8);
      const y = MID + a * (Math.sin(x * 0.55 + t * 9) * 0.7 + Math.sin(x * 1.31 - t * 5) * 0.3);
      d += (i ? "L" : "M") + x.toFixed(1) + " " + y.toFixed(1);
      e += (i ? "L" : "M") + x.toFixed(1) + " " + (MID - a).toFixed(1);
    }
    sig.setAttribute("d", d);
    env.setAttribute("d", e);
  };
  draw(0);
  if (!matchMedia("(prefers-reduced-motion: reduce)").matches) {
    let on = false, id = 0;
    const tick = (now) => { draw(now / 1000); id = on ? requestAnimationFrame(tick) : 0; };
    new IntersectionObserver(([e]) => {
      on = e.isIntersecting;
      if (on && !id) id = requestAnimationFrame(tick);
    }).observe(wave);
  }
}
