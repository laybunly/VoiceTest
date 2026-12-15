// Chat brain. If PROFILE.chatEndpoint is set, questions go to that AI function;
// otherwise (or if it fails) the built-in keyword answers below are used.
const P = window.PROFILE;
const firstName = P.name.split(" ")[0];
const list = (arr) => (arr.length > 1 ? arr.slice(0, -1).join(", ") + " and " + arr[arr.length - 1] : arr[0] || "");
const contactLines = () =>
  [
    P.contact.email && `• Email: ${P.contact.email}`,
    P.contact.github && `• GitHub: ${P.contact.github}`,
    P.contact.linkedin && `• LinkedIn: ${P.contact.linkedin}`,
  ]
    .filter(Boolean)
    .join("\n");

const intents = [
  { keys: ["hi", "hello", "hey", "hallo", "servus", "moin"],
    reply: () => `Hi! I'm ${firstName}. Ask me about my work, skills, projects, the places I've lived, or how to reach me.` },
  { keys: ["who", "about", "yourself", "introduce", "background", "what do you do", "do you do"],
    reply: () => P.about },
  { keys: ["skill", "stack", "tech", "programming", "good at", "know", "tools"],
    reply: () => `My main skills: ${list(P.skills)}.` },
  { keys: ["project", "built", "build", "portfolio", "work on", "working on"],
    reply: () => "Some things I've built (they're the red pins on the map):\n" + P.projects.map((p) => `• ${p.name}: ${p.description}`).join("\n") },
  { keys: ["experience", "job", "work", "career", "company", "employ"],
    reply: () => "My experience:\n" + P.experience.map((e) => `• ${e.title} at ${e.org} (${e.period})`).join("\n") },
  { keys: ["study", "studied", "education", "degree", "university", "school"],
    reply: () => `Education: ${P.education}.` },
  { keys: ["lived", "cities", "places", "island", "moved", "grew up", "world", "map"],
    reply: () => "Each island is a place I've lived:\n" + P.places.map((p) => `• ${p.name}: ${p.period}`).join("\n") },
  { keys: ["where", "location", "live", "based", "city", "from"],
    reply: () => `I'm based in ${P.location}.` },
  { keys: ["hobby", "hobbies", "free time", "fun", "interest", "weekend"],
    reply: () => `Outside of work I enjoy ${list(P.hobbies).toLowerCase()}.` },
  { keys: ["speak", "languages"], reply: () => `I speak ${list(P.languages)}.` },
  { keys: ["resume", "résumé", "cv"],
    reply: () => (P.resumeUrl ? `Here's my CV: ${P.resumeUrl}` : "Open “About me” at the top right for the short version of my CV.") },
  { keys: ["contact", "email", "reach", "hire", "linkedin", "github", "connect", "talk"],
    reply: () => "You can reach me here:\n" + contactLines() },
  { keys: ["thank", "thanks", "danke", "cool", "nice", "great", "love"],
    reply: () => "Happy to help! Anything else you'd like to know?" },
  { keys: ["bye", "goodbye", "ciao", "tschüss"], reply: () => "Thanks for stopping by! 👋" },
];

function keywordAnswer(text) {
  const q = " " + text.toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, " ") + " ";
  let best = null, bestScore = 0;
  for (const intent of intents) {
    // Whole-word match for short keys ("hi"), substring for longer ones ("skill" → "skills").
    const score = intent.keys.reduce((s, k) => s + (k.length <= 3 ? q.includes(` ${k} `) : q.includes(k)) * k.length, 0);
    if (score > bestScore) { best = intent; bestScore = score; }
  }
  return best
    ? best.reply()
    : `Good question! I don't have an answer for that here. Feel free to email me at ${P.contact.email}, or ask about my skills, projects, experience or the places I've lived.`;
}

const history = [];

export async function ask(text) {
  history.push({ role: "user", content: text });
  let reply = null;
  if (P.chatEndpoint) {
    try {
      const res = await fetch(P.chatEndpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ messages: history.slice(-12) }),
      });
      if (res.ok) reply = (await res.json()).reply;
    } catch { /* fall back to keywords */ }
  } else {
    await new Promise((r) => setTimeout(r, 500)); // a short "thinking" pause
  }
  reply = reply || keywordAnswer(text);
  history.push({ role: "assistant", content: reply });
  return reply;
}
