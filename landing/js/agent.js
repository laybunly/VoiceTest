// Chat with "Bunly's AI agent".
// Tries the AI backend (/api/chat, Claude). If it isn't reachable (local preview,
// static hosting, outage) it falls back to built-in answers drawn from the CV.
const ENDPOINT = "/api/chat";
const EMAIL = "bunly.lay@outlook.de";
const LINKEDIN = "https://www.linkedin.com/in/bunly-lay-577547110";

const WELCOME =
  "Hi! I'm Bunly's AI agent. Ask me anything about Bunly's work: voice agents, Claude, agent evaluation, past roles, or how to get in touch.";
const SUGGESTIONS = [
  "What does Bunly do?",
  "Tell me about the Viessmann voice agents",
  "How does Bunly evaluate agents?",
  "How can I get in touch?",
];

// ---------------- Built-in answers (fallback) ----------------
const intents = [
  { k: ["hi", "hey", "hello", "hallo", "moin", "servus"], a: "Hi! 👋 Ask me about Bunly's voice-agent work, Claude projects, how Bunly evaluates agents, or past roles." },
  { k: ["forward deployed", "fde", "what does", "who is", "about", "summary", "introduce", "do for", "role", "current"],
    a: "Bunly is a **Senior Forward Deployed Engineer at Salesforce** and the primary technical advisor to enterprise customers, from discovery and architecture through evaluation and go-live of production AI agents (chat, email and voice).\n\nThat includes taking Claudeforce (Salesforce + Anthropic) live at a global industrial company, and 6+ years in technical, customer-facing roles." },
  { k: ["viessmann", "voice", "phone", "call"],
    a: "Bunly is the lead FDE on **Viessmann's voice agents**: 3 production agents, 2 live in Germany and 1 in Austria. The work covers agentic architecture (deterministic vs. probabilistic patterns), architecture and code reviews, and bug resolution. Bunly presented this at Agentforce World Tour Munich.\n\nBunly also built EMEA's first voice-agent PoC on Agent Script (May 2026)." },
  { k: ["claude", "claudeforce", "anthropic", "bedrock", "gateway", "llm"],
    a: "Bunly was lead FDE for taking **Claudeforce** (Salesforce + Anthropic) live at a global industrial company:\n- onboarded the first 20 users across EMEA and the US\n- integrated Claude into the existing stack via an internal LLM gateway on AWS Bedrock\n- built custom Claude skills\n\nIt's now in active use. Bunly also builds with Claude Code day to day." },
  { k: ["eval", "test", "quality", "24", "pass rate", "testing center"],
    a: "For EMEA's first live Agent Script agent, Bunly built the evaluation suite in **Agentforce Testing Center** and took the pass rate from **14/24 to 24/24**, stable across repeated runs. Bunly co-authored a Salesforce Architects blog post on the approach. LLM evaluation frameworks and testing are a core part of how Bunly ships agents." },
  { k: ["agent script", "healthcare", "booking", "appointment", "apex"],
    a: "Bunly built and launched **EMEA's first live Agent Script agent**: appointment booking for a UK healthcare provider, including Apex classes for customer identification and booking, with an evaluation suite that reached a stable 24/24 pass rate." },
  { k: ["migration", "migrate", "text-to-voice", "text to voice", "skill"],
    a: "Bunly created a **Claude skill that automates text-to-voice agent migration**, cutting it from weeks to days. It's now used by many teams across Salesforce." },
  { k: ["automotive", "oem", "30m", "ux", "experience consultant", "car"],
    a: "From 2022 to 2025 Bunly was (Senior) Experience Consultant at Salesforce and **UX lead on a $30M, 2-year program** for a major automotive OEM across Italy, France, Portugal and the UK (Germany next), from kickoff to go-live, aligning C-level, IT and business stakeholders. Bunly was also an AI Ambassador, running EMEA-wide training on conversational AI and Agentforce." },
  { k: ["rag", "data360", "data cloud", "retrieval"],
    a: "Bunly fixed RAG performance bottlenecks (data quality, Data360 integration) and shared recurring integration patterns with Product Management and in github.com/forcedotcom/sf-skills." },
  { k: ["fraunhofer", "research", "ship", "bonn"],
    a: "From 2019 to 2021 Bunly was a **Research Scientist at Fraunhofer FKIE** in Bonn: customer-facing lead engineer for ship control station IT solutions (requirements, scoping, design, prototyping and user studies)." },
  { k: ["e.go", "ego", "startup", "unicorn", "ergonomic"],
    a: "Bunly joined **e.GO Mobile** in Aachen as one of the first 20 employees (working student 2015–2018, then Vehicle Ergonomics Engineer). By the time Bunly left, the startup had become a unicorn with almost 500 employees." },
  { k: ["experience", "career", "job", "worked", "employ", "background", "cv", "resume", "résumé"],
    a: "Bunly's path:\n- **Salesforce**: Senior Forward Deployed Engineer (2026–now); Experience Consultant → Senior (2022–2025)\n- **Fraunhofer FKIE**: Research Scientist (2019–2021)\n- **e.GO Mobile**: Working Student → Vehicle Ergonomics Engineer (2015–2019)\n- **RWTH Aachen**: B.Sc. & M.Sc. Mechanical Engineering" },
  { k: ["study", "studied", "education", "degree", "university", "rwth", "seoul", "hongik", "exchange"],
    a: "Bunly holds a **B.Sc. and M.Sc. in Mechanical Engineering from RWTH Aachen** (M.Sc. grade 1.6, 2010–2017), with an exchange semester at Hongik University in Seoul (2015)." },
  { k: ["skill", "stack", "tech", "tools", "python", "know", "good at"],
    a: "Bunly's toolkit:\n- **AI & agents**: agent architecture, LLM evaluation & testing, RAG, voice agents, prompt design, Agent Script, Agentforce\n- **Development**: Claude (Claude Code, skills, AWS Bedrock), Python, Apex, OpenAI API, Cursor\n- **Integration**: AWS Bedrock, enterprise LLM gateways, Data360, Salesforce clouds\n- **Customer-facing**: pre-sales with AEs, C-level discovery workshops, talks, enablement" },
  { k: ["speak", "talk", "conference", "world tour", "stage", "blog", "article"],
    a: "In 2026 Bunly spoke at **Agentforce World Tour Munich** (implementing Agentforce Voice with Viessmann), **Agentforce World Tour Frankfurt** (the agentic enterprise) and **Agentforce Manufacturing Connect** (implementing Agentforce Voice). Bunly also co-authored a Salesforce Architects blog post on agent evaluation." },
  { k: ["award", "certif", "champion", "legend", "mit"],
    a: "Awards: Agentforce Champion (2025) and High Performance Culture Award (2025) at Salesforce.\nCertificates: Salesforce Agentforce Legend (2026), Data Cloud, Administrator, UX Designer, and MIT: Designing & Building AI Products (2023)." },
  { k: ["language", "german", "english", "khmer", "chinese"],
    a: "Bunly speaks German (native) and English (fluent), plus basic Khmer and Teochew Chinese." },
  { k: ["badminton", "side project", "hobby", "free time"],
    a: "Bunly's side project is **Badminton Daily Coach**: a daily badminton training game (mobile web app, English and German), built with Claude Code." },
  { k: ["where", "location", "based", "live", "city", "cologne", "brühl", "remote"],
    a: "Bunly is based in **Brühl, in the Cologne area**, Germany." },
  { k: ["contact", "email", "mail", "reach", "hire", "linkedin", "connect", "talk to", "meet"],
    a: `The best way to reach Bunly is by email at ${EMAIL} or on LinkedIn: ${LINKEDIN}` },
  { k: ["thank", "thanks", "danke", "great", "cool", "nice"], a: "Happy to help! Anything else you'd like to know about Bunly's work?" },
  { k: ["bye", "ciao", "tschüss"], a: "Thanks for stopping by! 👋" },
];

function localAnswer(text) {
  const q = " " + text.toLowerCase().replace(/[^\p{L}\p{N}\s.\-]/gu, " ") + " ";
  let best = null, score = 0;
  for (const it of intents) {
    const s = it.k.reduce((n, k) => n + (k.length <= 3 ? q.includes(` ${k} `) : q.includes(k)) * k.length, 0);
    if (s > score) { best = it; score = s; }
  }
  return best ? best.a : `I don't have an answer to that in Bunly's CV. You can ask Bunly directly at ${EMAIL}.`;
}

// ---------------- Tiny, safe markdown renderer ----------------
const esc = (s) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
function inline(s) {
  return esc(s)
    .replace(/\*\*(.+?)\*\*/g, "<b>$1</b>")
    .replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+|mailto:[^\s)]+)\)/g, '<a href="$2" target="_blank" rel="noopener">$1</a>')
    .replace(/(^|[\s(])(https?:\/\/[^\s<)]+[^\s<).,])/g, '$1<a href="$2" target="_blank" rel="noopener">$2</a>')
    .replace(/(^|[\s(])(github\.com\/[^\s<)]+[^\s<).,])/g, '$1<a href="https://$2" target="_blank" rel="noopener">$2</a>')
    .replace(/(^|[\s(])([\w.+-]+@[\w-]+\.[\w.]+[a-z])/gi, '$1<a href="mailto:$2">$2</a>');
}
function render(md) {
  const out = [];
  let list = null;
  for (const raw of md.split("\n")) {
    const line = raw.trimEnd();
    const li = line.match(/^\s*(?:[-•*]|\d+\.)\s+(.*)$/);
    if (li) { (list ||= []).push(`<li>${inline(li[1])}</li>`); continue; }
    if (list) { out.push(`<ul>${list.join("")}</ul>`); list = null; }
    if (line.trim()) out.push(`<p>${inline(line)}</p>`);
  }
  if (list) out.push(`<ul>${list.join("")}</ul>`);
  return out.join("");
}

// ---------------- UI ----------------
export function initAgent({ orb }) {
  const log = document.getElementById("agentLog");
  const form = document.getElementById("agentForm");
  const input = document.getElementById("agentInput");
  const send = form.querySelector("button");
  const status = document.getElementById("agentStatus");
  const suggest = document.getElementById("agentSuggest");
  const history = [];
  let mode = "unknown"; // "ai" | "local"
  let busy = false;

  const scroll = () => { log.scrollTop = log.scrollHeight; };
  function bubble(cls, html) {
    const el = document.createElement("div");
    el.className = `msg ${cls}`;
    el.innerHTML = html;
    log.append(el);
    scroll();
    return el;
  }
  function setStatus(kind) {
    status.classList.toggle("busy", kind !== "idle");
    status.lastChild.textContent =
      kind === "thinking" ? " Thinking…" : kind === "speaking" ? " Answering…" :
      mode === "local" ? " Online · quick answers from my CV" : " Online · answers from my CV";
  }

  bubble("bot", render(WELCOME));
  SUGGESTIONS.forEach((s) => {
    const b = document.createElement("button");
    b.type = "button";
    b.textContent = s;
    b.addEventListener("click", () => ask(s));
    suggest.append(b);
  });

  async function streamFromAI(onText) {
    const res = await fetch(ENDPOINT, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ messages: history.slice(-12) }),
    });
    if (!res.ok || !res.body || !(res.headers.get("content-type") || "").startsWith("text/plain")) {
      throw new Error(`backend ${res.status}`);
    }
    const reader = res.body.getReader();
    const dec = new TextDecoder();
    let text = "";
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      text += dec.decode(value, { stream: true });
      onText(text);
    }
    return text;
  }

  async function typeOut(full, onText) {
    // Simulated streaming for local answers, so both modes feel the same.
    const words = full.split(/(\s+)/);
    let text = "";
    for (let i = 0; i < words.length; i++) {
      text += words[i];
      if (i % 2 === 0) { onText(text); await new Promise((r) => setTimeout(r, 18 + Math.random() * 30)); }
    }
    onText(full);
    return full;
  }

  async function ask(question) {
    question = question.trim();
    if (!question || busy) return;
    busy = true; send.disabled = true;
    suggest.hidden = true;
    bubble("user", esc(question));
    history.push({ role: "user", content: question });

    const typing = bubble("bot typing", "<i></i><i></i><i></i>");
    orb.setState("thinking"); setStatus("thinking");

    let el = null, last = 0;
    const onText = (t) => {
      if (!el) { typing.remove(); el = bubble("bot caret", ""); orb.setState("speaking"); setStatus("speaking"); }
      el.innerHTML = render(t);
      if (t.length - last > 12) { orb.pulse(); last = t.length; }
      scroll();
    };

    let answer = "";
    if (mode !== "local") {
      try {
        answer = await streamFromAI(onText);
        mode = "ai";
      } catch {
        if (el) answer = el.textContent; // partial answer survived; keep it
        else mode = mode === "ai" ? "ai" : "local";
      }
    }
    if (!answer) {
      await new Promise((r) => setTimeout(r, 450));
      answer = await typeOut(localAnswer(question), onText);
    }
    el?.classList.remove("caret");
    history.push({ role: "assistant", content: answer });
    orb.setState("idle"); setStatus("idle");
    busy = false; send.disabled = false;
    if (matchMedia("(hover: hover)").matches) input.focus();
  }

  form.addEventListener("submit", (e) => {
    e.preventDefault();
    const q = input.value;
    input.value = "";
    ask(q);
  });

  return {
    focus() { input.focus({ preventScroll: true }); },
  };
}
