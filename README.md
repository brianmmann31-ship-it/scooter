# Scooter Architect

Elite AI software architect and project orchestrator. Analyzes projects, produces clean specs. Never writes code.

---

## Deploy on DigitalOcean (web console)

```bash
# 1. Clone the repo
git clone https://github.com/YOUR_USERNAME/scooter-architect.git
cd scooter-architect

# 2. Install dependencies
npm install

# 3. Start with PM2 (keeps it alive after console closes)
pm2 start server.js --name scooter-architect
pm2 save

# 4. Verify it's running
pm2 status
pm2 logs scooter-architect
```

App runs on **port 3002** by default.

---

## Environment Variables on DO

Keys are already on the server. Verify their exact names match these:

| Variable          | Provider        |
|-------------------|-----------------|
| UNFILTERED_KEY_1  | Unfiltered (1)  |
| UNFILTERED_KEY_2  | Unfiltered (2)  |
| CEREBRAS_KEY_1    | Cerebras (1)    |
| CEREBRAS_KEY_2    | Cerebras (2)    |
| GROQ_KEY_1        | Groq (1)        |
| GROQ_KEY_2        | Groq (2)        |
| SAMBANOVA_KEY     | SambaNova       |
| GEMINI_KEY        | Google Gemini   |
| AIML_KEY          | AIML            |
| OPENROUTER_KEY    | OpenRouter      |
| HUGGINGFACE_KEY   | HuggingFace     |
| DEEPSEEK_KEY      | DeepSeek (Turbo)|
| PORT              | 3002            |

> If your DO env vars use a different naming convention (e.g. UNFILTERED_KEY and UNFILTERED_KEY2 instead of _1/_2), update the `keyEnv` fields in `lib/providers.js`.

---

## Update / Redeploy

```bash
cd scooter-architect
git pull
npm install
pm2 restart scooter-architect
```

---

## File Structure

```
scooter-architect/
├── server.js           # Express server, all routes
├── package.json
├── .gitignore
├── lib/
│   ├── chatManager.js  # Provider rotation, key tracking, system prompt
│   ├── providers.js    # All API configs and call logic
│   └── storage.js      # Server-side chat persistence (JSON files)
├── public/
│   ├── index.html      # App shell (home + chat screens)
│   ├── style.css       # Full dark/fire theme, 19px font
│   ├── app.js          # All frontend logic
│   └── logo.png        # Scooter logo
└── data/               # Auto-created at runtime, gitignored
    ├── chats/          # One JSON file per saved chat
    └── meta.json       # Tracks last active chat
```
