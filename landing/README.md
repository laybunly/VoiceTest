# Bunly Lay: personal website

A one-page professional site with:

- **An AI agent in the hero** that answers questions about my work, grounded in my CV and running on Claude Haiku 5.5. It streams its answers, and a 3D "voice orb" ripples while it talks.
- **A scroll-driven 3D journey**: low-poly islands for Aachen → Seoul → Bonn → Cologne area. As visitors scroll, my character walks from island to island. In dark mode it becomes a night scene.
- Selected work, speaking, skills and contact sections. Light and dark mode, phone-friendly, and readable without JavaScript.

There is no build step. It's plain HTML, CSS and ES modules, with three.js stored in `vendor/`.

## Files

| Path | What it is |
|---|---|
| `index.html` | All page content. Edit text here. |
| `styles.css` | Design: colours, layout, light/dark mode |
| `js/main.js` | Scroll reveals, floating chat, lazy-loads the 3D journey |
| `js/agent.js` | Chat UI. Calls `/api/chat`; when that isn't reachable, it falls back to built-in answers from the CV. |
| `js/orb.js` | The 3D voice orb (custom shader) |
| `js/journey.js` | The 3D island world. Islands, landmarks and the character are all modelled in code. |
| `api/chat.js` | Serverless function that streams answers from Claude |
| `api/_knowledge.js` | What the AI agent knows: the CV and answering rules. **Update this when the CV changes.** |
| `vendor/three.module.min.js` | three.js r187 (MIT licence) |

## Preview locally

```bash
cd landing
python3 -m http.server 8000     # then open http://localhost:8000
```

Without the API, the chat uses the built-in answers, so everything still works. To try the real AI locally, use `npx vercel dev` with `ANTHROPIC_API_KEY` set.

## Deploy on Vercel (free tier is enough)

1. Import the GitHub repository at vercel.com/new.
2. Set **Root Directory** to `landing`. No framework and no build command are needed.
3. Under **Settings → Environment Variables**, add `ANTHROPIC_API_KEY`. You create the key in the Claude Console (platform.claude.com).
4. Deploy, then add your own domain under **Settings → Domains** if you like.

**Protect your budget:** in the Claude Console, set a monthly spend limit for the workspace that owns the key. The function also caps message length, conversation length and questions per visitor. That cap is a best-effort limit per server instance.

Expected cost with Claude Haiku 5.5 ($0.10 / $0.50 per million input/output tokens, and the CV prompt is cached): roughly $0.0005 per question, so about $0.50 per 1,000 questions.

## Before going live: check these

- **Customer names:** Viessmann is named, since it was presented publicly. The Claudeforce customer is kept anonymous ("a global industrial company"), both on the page and in the agent's instructions. Change this in `index.html` and `api/_knowledge.js` if you're cleared to name it.
- **Links to add:** the Salesforce Architects blog post (in the Speaking section) and Badminton Daily Coach have no URL yet.
- **CV download:** add a PDF without your phone number as `landing/cv.pdf` and a button for it in the hero if you want one.
- **Phone number:** deliberately not on the site.
