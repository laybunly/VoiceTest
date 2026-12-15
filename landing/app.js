(function () {
  const P = window.PROFILE;
  const $ = (id) => document.getElementById(id);
  const el = (tag, props = {}, children = []) => {
    const n = Object.assign(document.createElement(tag), props);
    children.forEach((c) => n.append(c));
    return n;
  };
  const firstName = P.name.split(" ")[0];

  // ---------- Render the page ----------
  document.title = `${P.name} — ${P.role}`;
  $("avatar").textContent = P.name.split(" ").map((w) => w[0]).slice(0, 2).join("");
  $("name").textContent = P.name;
  $("role").textContent = `${P.role} · ${P.location}`;
  $("tagline").textContent = P.tagline;
  $("about").textContent = P.about;
  $("chatName").textContent = firstName;
  $("footer").textContent = `© ${new Date().getFullYear()} ${P.name}`;

  const links = [
    P.contact.email && ["Email", `mailto:${P.contact.email}`],
    P.contact.github && ["GitHub", P.contact.github],
    P.contact.linkedin && ["LinkedIn", P.contact.linkedin],
  ].filter(Boolean);
  links.forEach(([label, href]) => $("links").append(el("a", { href, textContent: label, target: "_blank", rel: "noopener" })));

  P.skills.forEach((s) => $("skills").append(el("li", { textContent: s })));

  P.projects.forEach((p) => {
    const title = p.link ? el("a", { href: p.link, textContent: p.name, target: "_blank", rel: "noopener" }) : p.name;
    $("projects").append(el("div", { className: "card" }, [el("h3", {}, [title]), el("p", { textContent: p.description })]));
  });

  P.experience.forEach((e) =>
    $("experience").append(el("li", {}, [el("strong", { textContent: `${e.title} — ${e.org}` }), el("span", { textContent: e.period })]))
  );

  // ---------- Chat: keyword intents answered from the profile ----------
  const list = (arr) => (arr.length > 1 ? arr.slice(0, -1).join(", ") + " and " + arr[arr.length - 1] : arr[0] || "");

  const intents = [
    { keys: ["hi", "hello", "hey", "hallo", "servus", "moin"],
      reply: () => `Hi! I'm ${firstName}. Ask me about my work, skills, projects or how to reach me.` },
    { keys: ["who", "about", "yourself", "what do you do", "do you do", "introduce", "background"],
      reply: () => `${P.about}` },
    { keys: ["skill", "stack", "tech", "language", "programming", "good at", "know"],
      reply: () => `My main skills: ${list(P.skills)}.` },
    { keys: ["project", "built", "build", "portfolio", "work on", "working on"],
      reply: () => "Some things I've built:\n" + P.projects.map((p) => `• ${p.name}: ${p.description}`).join("\n") },
    { keys: ["experience", "job", "work", "career", "company", "employ"],
      reply: () => "My experience:\n" + P.experience.map((e) => `• ${e.title} at ${e.org} (${e.period})`).join("\n") },
    { keys: ["study", "studied", "education", "degree", "university", "school"],
      reply: () => `Education: ${P.education}.` },
    { keys: ["where", "location", "live", "based", "city", "from"],
      reply: () => `I'm based in ${P.location}.` },
    { keys: ["hobby", "hobbies", "free time", "fun", "interest", "weekend"],
      reply: () => `Outside of work I enjoy ${list(P.hobbies).toLowerCase()}.` },
    { keys: ["speak", "languages"],
      reply: () => `I speak ${list(P.languages)}.` },
    { keys: ["contact", "email", "reach", "hire", "linkedin", "github", "connect", "talk"],
      reply: () => "You can reach me here:\n" + links.map(([l, h]) => `• ${l}: ${h.replace("mailto:", "")}`).join("\n") },
    { keys: ["thank", "thanks", "danke", "cool", "nice", "great"],
      reply: () => "Happy to help! Anything else you'd like to know?" },
    { keys: ["bye", "goodbye", "ciao", "tschüss"],
      reply: () => "Thanks for stopping by! 👋" },
  ];

  function answer(text) {
    const q = " " + text.toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, " ") + " ";
    let best = null, bestScore = 0;
    for (const intent of intents) {
      // Whole-word match for short keys ("hi"), substring for longer ones ("skill" → "skills").
      const score = intent.keys.reduce((s, k) => s + (k.length <= 3 ? q.includes(` ${k} `) : q.includes(k)) * k.length, 0);
      if (score > bestScore) { best = intent; bestScore = score; }
    }
    return best
      ? best.reply()
      : `Good question! I don't have an answer for that here — feel free to email me at ${P.contact.email}. You can also ask about my skills, projects, experience or hobbies.`;
  }

  const log = $("chatLog");
  function addMsg(text, who) {
    const m = el("div", { className: `msg ${who}`, textContent: text });
    log.append(m);
    log.scrollTop = log.scrollHeight;
    return m;
  }
  function ask(text) {
    if (!text.trim()) return;
    addMsg(text, "user");
    const typing = addMsg("typing…", "bot typing");
    setTimeout(() => { typing.remove(); addMsg(answer(text), "bot"); }, 450);
  }

  ["What do you do?", "Skills", "Projects", "How can I contact you?"].forEach((s) =>
    $("chatSuggest").append(el("button", { type: "button", textContent: s, onclick: () => ask(s) }))
  );

  $("chatForm").addEventListener("submit", (e) => {
    e.preventDefault();
    ask($("chatInput").value);
    $("chatInput").value = "";
  });

  const chat = $("chat"), toggle = $("chatToggle");
  let greeted = false;
  function setOpen(open) {
    chat.hidden = !open;
    toggle.setAttribute("aria-expanded", open);
    if (open) {
      if (!greeted) { addMsg(`Hi! I'm ${firstName} 👋 Ask me anything about me.`, "bot"); greeted = true; }
      $("chatInput").focus();
    }
  }
  toggle.addEventListener("click", () => setOpen(chat.hidden));
  $("chatClose").addEventListener("click", () => setOpen(false));
})();
