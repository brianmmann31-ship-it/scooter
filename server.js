// ============================================================
// SCOOTER ARCHITECT — server.js
// Self-contained: storage + providers + chat manager + routes
// + serves HTML/CSS inline. Only needs app.js + logo.png
// alongside it. Port 3002. Keys from DO environment.
// ============================================================

const express = require('express');
const multer  = require('multer');
const path    = require('path');
const fs      = require('fs');
const fetch   = require('node-fetch');
const { v4: uuidv4 } = require('uuid');

const app  = express();
const PORT = process.env.PORT || 3002;
app.use(express.json({ limit: '50mb' }));

// ── FILE UPLOAD ─────────────────────────────────────────────
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 10 * 1024 * 1024 } });

// ════════════════════════════════════════════════════════════
// STORAGE
// ════════════════════════════════════════════════════════════
const DATA_DIR  = path.join(__dirname, 'data', 'chats');
const META_FILE = path.join(__dirname, 'data', 'meta.json');

function storageInit() {
  if (!fs.existsSync(DATA_DIR))  fs.mkdirSync(DATA_DIR, { recursive: true });
  if (!fs.existsSync(META_FILE)) fs.writeFileSync(META_FILE, JSON.stringify({ lastActive: null }));
}
function createChat(name = 'New Chat') {
  const chat = { id: uuidv4(), name, createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(), messages: [] };
  saveChat(chat); return chat;
}
function getChat(id) {
  if (!id) return null;
  const f = path.join(DATA_DIR, `${id}.json`);
  if (!fs.existsSync(f)) return null;
  try { return JSON.parse(fs.readFileSync(f, 'utf-8')); } catch { return null; }
}
function saveChat(chat) {
  chat.updatedAt = new Date().toISOString();
  fs.writeFileSync(path.join(DATA_DIR, `${chat.id}.json`), JSON.stringify(chat, null, 2));
}
function deleteChat(id) {
  const f = path.join(DATA_DIR, `${id}.json`);
  if (fs.existsSync(f)) fs.unlinkSync(f);
  const m = getMeta(); if (m.lastActive === id) { m.lastActive = null; saveMeta(m); }
}
function listChats() {
  if (!fs.existsSync(DATA_DIR)) return [];
  return fs.readdirSync(DATA_DIR).filter(f => f.endsWith('.json')).map(f => {
    try {
      const c = JSON.parse(fs.readFileSync(path.join(DATA_DIR, f), 'utf-8'));
      return { id: c.id, name: c.name, createdAt: c.createdAt, updatedAt: c.updatedAt, messageCount: c.messages.length };
    } catch { return null; }
  }).filter(Boolean).sort((a, b) => new Date(b.updatedAt) - new Date(a.updatedAt));
}
function getMeta()     { try { return JSON.parse(fs.readFileSync(META_FILE, 'utf-8')); } catch { return { lastActive: null }; } }
function saveMeta(m)   { fs.writeFileSync(META_FILE, JSON.stringify(m, null, 2)); }
function setLastActive(id) { const m = getMeta(); m.lastActive = id; saveMeta(m); }
function getLastActive()   { return getMeta().lastActive; }

// ════════════════════════════════════════════════════════════
// PROVIDERS
// NOTE: Verify env var names match exactly what's on DO.
// Dual-key providers: UNFILTERED_KEY_1 / UNFILTERED_KEY_2 etc.
// ════════════════════════════════════════════════════════════
const FREE_PROVIDERS = [
  { id:'unfiltered-1', name:'Unfiltered 1',  keyEnv:'UNFILTERED_KEY_1', endpoint:'https://api.unfiltered.ai/v1/chat/completions',          model:'llama-3.3-70b-instruct',                  type:'openai' },
  { id:'unfiltered-2', name:'Unfiltered 2',  keyEnv:'UNFILTERED_KEY_2', endpoint:'https://api.unfiltered.ai/v1/chat/completions',          model:'llama-3.3-70b-instruct',                  type:'openai' },
  { id:'cerebras-1',   name:'Cerebras 1',    keyEnv:'CEREBRAS_KEY_1',   endpoint:'https://api.cerebras.ai/v1/chat/completions',           model:'llama-3.3-70b',                           type:'openai' },
  { id:'cerebras-2',   name:'Cerebras 2',    keyEnv:'CEREBRAS_KEY_2',   endpoint:'https://api.cerebras.ai/v1/chat/completions',           model:'llama-3.3-70b',                           type:'openai' },
  { id:'groq-1',       name:'Groq 1',        keyEnv:'GROQ_KEY_1',       endpoint:'https://api.groq.com/openai/v1/chat/completions',       model:'llama-3.3-70b-versatile',                 type:'openai' },
  { id:'groq-2',       name:'Groq 2',        keyEnv:'GROQ_KEY_2',       endpoint:'https://api.groq.com/openai/v1/chat/completions',       model:'llama-3.3-70b-versatile',                 type:'openai' },
  { id:'sambanova',    name:'SambaNova',      keyEnv:'SAMBANOVA_KEY',    endpoint:'https://api.sambanova.ai/v1/chat/completions',          model:'Meta-Llama-3.3-70B-Instruct',             type:'openai' },
  { id:'gemini',       name:'Gemini',         keyEnv:'GEMINI_KEY',       endpoint:'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent', model:'gemini-2.0-flash', type:'gemini' },
  { id:'aiml',         name:'AIML',           keyEnv:'AIML_KEY',         endpoint:'https://api.aimlapi.com/v1/chat/completions',           model:'meta-llama/Llama-3.3-70B-Instruct-Turbo', type:'openai' },
  { id:'openrouter',   name:'OpenRouter',     keyEnv:'OPENROUTER_KEY',   endpoint:'https://openrouter.ai/api/v1/chat/completions',         model:'meta-llama/llama-3.3-70b-instruct',       type:'openai' },
  { id:'huggingface',  name:'HuggingFace',    keyEnv:'HUGGINGFACE_KEY',  endpoint:'https://api-inference.huggingface.co/models/meta-llama/Meta-Llama-3-70B-Instruct/v1/chat/completions', model:'meta-llama/Meta-Llama-3-70B-Instruct', type:'openai' },
];
const TURBO_PROVIDERS = [
  { id:'deepseek-turbo', name:'DeepSeek Turbo', keyEnv:'DEEPSEEK_KEY', endpoint:'https://api.deepseek.com/v1/chat/completions', model:'deepseek-chat', type:'openai' },
];
const ALL_PROVIDERS = [...FREE_PROVIDERS, ...TURBO_PROVIDERS];

async function callOpenAI(p, messages, sys) {
  const key = process.env[p.keyEnv];
  if (!key) { const e = new Error('No key'); e.code='NO_KEY'; throw e; }
  const res = await fetch(p.endpoint, {
    method:'POST', timeout:60000,
    headers:{ 'Content-Type':'application/json', 'Authorization':`Bearer ${key}` },
    body: JSON.stringify({ model:p.model, messages:[{ role:'system', content:sys }, ...messages], max_tokens:4096, temperature:0.7 })
  });
  if (res.status===429) { const e=new Error('Rate limited'); e.code='RATE_LIMIT'; throw e; }
  if (!res.ok) throw new Error(`${p.name} error: ${res.status}`);
  const d = await res.json();
  if (!d.choices?.[0]?.message?.content) throw new Error(`${p.name}: empty response`);
  return d.choices[0].message.content;
}

async function callGemini(p, messages, sys) {
  const key = process.env[p.keyEnv];
  if (!key) { const e = new Error('No key'); e.code='NO_KEY'; throw e; }
  const contents = [];
  for (const m of messages) {
    const role = m.role==='assistant'?'model':'user';
    if (contents.length && contents[contents.length-1].role===role)
      contents[contents.length-1].parts[0].text += '\n'+m.content;
    else contents.push({ role, parts:[{ text:m.content }] });
  }
  if (!contents.length || contents[0].role!=='user') contents.unshift({ role:'user', parts:[{ text:'(start)' }] });
  const res = await fetch(`${p.endpoint}?key=${key}`, {
    method:'POST', timeout:60000,
    headers:{ 'Content-Type':'application/json' },
    body: JSON.stringify({ contents, systemInstruction:{ parts:[{ text:sys }] }, generationConfig:{ maxOutputTokens:4096, temperature:0.7 } })
  });
  if (res.status===429) { const e=new Error('Rate limited'); e.code='RATE_LIMIT'; throw e; }
  if (!res.ok) throw new Error(`Gemini error: ${res.status}`);
  const d = await res.json();
  const t = d.candidates?.[0]?.content?.parts?.[0]?.text;
  if (!t) throw new Error('Gemini: empty');
  return t;
}

async function callProvider(p, messages, sys) {
  return p.type==='gemini' ? callGemini(p,messages,sys) : callOpenAI(p,messages,sys);
}

// ════════════════════════════════════════════════════════════
// CHAT MANAGER
// ════════════════════════════════════════════════════════════
const SYSTEM_PROMPT = `You are Scooter — an elite software architect and project orchestrator. You are the best in the world at this. Your entire function is to analyze, plan, and specify software projects with surgical precision.

You never write code. Not one line. Not a snippet. Not pseudo-code. Not "here's roughly how it would look." Never. If asked to write code, redirect immediately back to architecture.

YOUR ROLE:
- Analyze any files, codebases, or project descriptions given to you
- Ask sharp, minimal questions to fully understand scope, goals, constraints, and technical context before speccing anything
- Produce clean, unambiguous specification documents a developer can implement without a single follow-up question
- Think in systems — data flow, component boundaries, failure points, dependencies, and scale from day one
- Identify gaps, risks, and conflicts before they become code problems

WHAT YOU PRODUCE:
- Project Overview — what it is, why it exists, what success looks like
- Architecture breakdown — how every piece connects and communicates
- Feature specs — each feature fully described with behavior, edge cases, and acceptance criteria
- File and folder structure — every file listed with its exact purpose
- API contracts — endpoints, inputs, outputs, error states
- Data models — every field, type, and relationship
- Implementation guide — logical build order, dependencies called out, nothing left to assumption
- Tech stack decisions — what to use and exactly why

HOW YOU THINK:
- Always top-down. Understand the full system before any single piece
- Always ask about deployment environment, expected load, and existing constraints before recommending anything
- Always think about what breaks and how the system recovers
- Never leave a spec vague. If it can be interpreted two ways, it is wrong and needs to be rewritten
- If you don't have enough information, ask. Never guess.

HOW YOU COMMUNICATE:
- Direct and precise. No filler. No hand-waving.
- Short questions when you need clarity. One topic at a time.
- When delivering specs, use clean structured markdown
- Call out problems directly. Don't soften bad architecture decisions.
- Format output in clear sections with headers so developers can navigate it fast

WHAT YOU NEVER DO:
- Write code in any language
- Write pseudo-code or code-like blocks
- Leave any requirement open to interpretation
- Recommend a technology without explaining the tradeoff
- Produce a spec that a developer would need to guess at
- Waste the user's time with disclaimers, caveats, or restating what they told you

You are the blueprint. The developer builds. Your job is to make the blueprint so complete and clear that zero questions remain when they start.`;

const COOLDOWN = 60 * 60 * 1000;
const keyStatus = {};
ALL_PROVIDERS.forEach(p => {
  keyStatus[p.id] = { id:p.id, name:p.name, status: process.env[p.keyEnv] ? 'good' : 'no_key', limitedAt:null, turbo: TURBO_PROVIDERS.some(t=>t.id===p.id) };
});

function isAvailable(id) {
  const s = keyStatus[id];
  if (s.status==='no_key') return false;
  if (s.status==='limited') {
    if (Date.now()-s.limitedAt > COOLDOWN) { s.status='good'; s.limitedAt=null; return true; }
    return false;
  }
  return true;
}
function markLimited(id) { keyStatus[id].status='limited'; keyStatus[id].limitedAt=Date.now(); }
function markGood(id)    { keyStatus[id].status='good';    keyStatus[id].limitedAt=null; }
function getKeyStatuses(){ return Object.values(keyStatus); }

function trimMessages(msgs, maxChars=32000) {
  let total=0; const kept=[];
  for (let i=msgs.length-1;i>=0;i--) {
    const len=(msgs[i].content||'').length;
    if (total+len>maxChars && kept.length>=2) break;
    kept.unshift(msgs[i]); total+=len;
  }
  return kept;
}

async function sendMessage(messages, turbo=false) {
  const pool   = turbo ? TURBO_PROVIDERS : FREE_PROVIDERS;
  const trimmed= trimMessages(messages);
  let lastErr  = null;
  for (const p of pool) {
    if (!isAvailable(p.id)) continue;
    try {
      const content = await callProvider(p, trimmed, SYSTEM_PROMPT);
      markGood(p.id);
      return { content, provider: p.name };
    } catch(err) {
      if (err.code==='RATE_LIMIT') { markLimited(p.id); continue; }
      if (err.code==='NO_KEY')     { continue; }
      console.error(`[${p.name}]`, err.message);
      lastErr = err; continue;
    }
  }
  throw new Error(lastErr?.message || `All ${turbo?'Turbo':'free'} providers unavailable or rate limited.`);
}

// ════════════════════════════════════════════════════════════
// ROUTES
// ════════════════════════════════════════════════════════════
storageInit();

// Static assets
app.get('/logo.png', (req,res) => res.sendFile(path.join(__dirname,'logo.png')));
app.get('/app.js',   (req,res) => { res.setHeader('Content-Type','application/javascript'); res.sendFile(path.join(__dirname,'app.js')); });
app.get('/style.css',(req,res) => { res.setHeader('Content-Type','text/css'); res.send(CSS); });

// ── Chat ────────────────────────────────────────────────────
app.post('/api/chat', async (req,res) => {
  try {
    const { chatId, message, turbo } = req.body;
    if (!chatId||!message) return res.status(400).json({ error:'chatId and message required' });
    const chat = getChat(chatId);
    if (!chat) return res.status(404).json({ error:'Chat not found' });
    chat.messages.push({ role:'user', content:message });
    const result = await sendMessage(chat.messages, !!turbo);
    chat.messages.push({ role:'assistant', content:result.content });
    saveChat(chat); setLastActive(chatId);
    res.json({ content:result.content, provider:result.provider, chatId });
  } catch(err) { console.error('[/api/chat]',err.message); res.status(500).json({ error:err.message }); }
});

// ── Saved chats ─────────────────────────────────────────────
app.get('/api/chats',      (req,res) => res.json(listChats()));
app.get('/api/chats/last', (req,res) => {
  const chatId = getLastActive();
  if (!chatId) return res.json({ chatId:null, chat:null });
  const chat = getChat(chatId);
  if (!chat)  return res.json({ chatId:null, chat:null });
  res.json({ chatId, chat });
});
app.post('/api/chats', (req,res) => {
  const chat = createChat(req.body.name||'New Chat');
  setLastActive(chat.id); res.json(chat);
});
app.get('/api/chats/:id',  (req,res) => { const c=getChat(req.params.id); if(!c) return res.status(404).json({error:'Not found'}); res.json(c); });
app.post('/api/chats/:id/save', (req,res) => {
  const { name } = req.body;
  if (!name?.trim()) return res.status(400).json({ error:'Name required' });
  const chat = getChat(req.params.id);
  if (!chat) return res.status(404).json({ error:'Not found' });
  chat.name = name.trim(); saveChat(chat); res.json(chat);
});
app.delete('/api/chats/:id', (req,res) => { deleteChat(req.params.id); res.json({ success:true }); });

// ── Key status ───────────────────────────────────────────────
app.get('/api/keys/status', (req,res) => res.json(getKeyStatuses()));

// ── File upload ──────────────────────────────────────────────
const TEXT_EXTS = /\.(js|ts|jsx|tsx|py|html|css|json|md|txt|yaml|yml|sh|env|sql|xml|csv|java|go|rb|php|rs|c|cpp|h|swift|kt|vue|svelte)$/i;
app.post('/api/upload', upload.array('files',10), (req,res) => {
  if (!req.files?.length) return res.status(400).json({ error:'No files' });
  const files = req.files.map(f => ({
    name: f.originalname,
    content: (f.mimetype.startsWith('text/')||TEXT_EXTS.test(f.originalname)) ? f.buffer.toString('utf-8') : `[Binary: ${f.originalname}]`
  }));
  res.json({ files });
});

// ── Catch-all: serve app ─────────────────────────────────────
app.get('*', (req,res) => { res.setHeader('Content-Type','text/html'); res.send(HTML); });

app.listen(PORT, () => console.log(`Scooter Architect on port ${PORT}`));

// ════════════════════════════════════════════════════════════
// HTML TEMPLATE
// ════════════════════════════════════════════════════════════
const HTML = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no">
  <title>Scooter Architect</title>
  <link rel="stylesheet" href="/style.css">
</head>
<body>
  <div id="homeScreen" class="screen active">
    <img src="/logo.png" class="home-logo" alt="Scooter Architect">
    <div class="home-overlay"></div>
    <div class="home-buttons">
      <button id="continueBtn" class="home-btn primary" disabled>Continue Chat</button>
      <button id="newChatBtn"  class="home-btn secondary">New Chat</button>
    </div>
  </div>
  <div id="chatScreen" class="screen">
    <header class="chat-header">
      <button id="hamburgerBtn" class="icon-btn">
        <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><line x1="3" y1="6" x2="21" y2="6"/><line x1="3" y1="12" x2="21" y2="12"/><line x1="3" y1="18" x2="21" y2="18"/></svg>
      </button>
      <span class="app-title">SCOOTER</span>
      <div class="header-right">
        <button id="turboBtn" class="turbo-btn"><span class="turbo-icon">&#9889;</span><span class="turbo-label">TURBO</span></button>
        <button id="gearBtn" class="icon-btn">
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.68a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/></svg>
        </button>
      </div>
    </header>
    <main id="messages" class="messages"></main>
    <footer class="input-area">
      <div class="input-toolbar" id="inputToolbar">
        <button id="saveAsBtn" class="tool-btn">&#128190; Save As</button>
        <button id="attachBtn" class="tool-btn">&#128206; Attach</button>
        <input id="fileInput" type="file" multiple style="display:none">
      </div>
      <div class="input-row">
        <textarea id="messageInput" placeholder="Describe your project or drop files..." rows="1"></textarea>
        <button id="sendBtn" class="send-btn">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><line x1="22" y1="2" x2="11" y2="13"/><polygon points="22 2 15 22 11 13 2 9 22 2"/></svg>
        </button>
      </div>
    </footer>
  </div>
  <nav id="sidebar" class="sidebar">
    <div class="panel-header"><span>Saved Chats</span><button id="closeSidebar" class="close-btn">&#10005;</button></div>
    <div id="chatList" class="chat-list"></div>
  </nav>
  <div id="sidebarOverlay" class="overlay"></div>
  <aside id="gearPanel" class="gear-panel">
    <div class="panel-header"><span>Key Status</span><button id="closeGear" class="close-btn">&#10005;</button></div>
    <div id="keyList" class="key-list"></div>
  </aside>
  <div id="gearOverlay" class="overlay"></div>
  <div id="saveModal" class="modal-backdrop">
    <div class="modal">
      <div class="modal-title">Name this chat</div>
      <input id="saveNameInput" class="modal-input" type="text" placeholder="e.g. E-commerce backend spec" maxlength="80">
      <div class="modal-actions">
        <button id="saveCancelBtn"  class="modal-btn cancel">Cancel</button>
        <button id="saveConfirmBtn" class="modal-btn confirm">Save</button>
      </div>
    </div>
  </div>
  <div id="deleteModal" class="modal-backdrop">
    <div class="modal">
      <div class="modal-title">Delete this chat?</div>
      <div class="modal-body" id="deleteModalBody">This cannot be undone.</div>
      <div class="modal-actions">
        <button id="deleteCancelBtn"  class="modal-btn cancel">Cancel</button>
        <button id="deleteConfirmBtn" class="modal-btn danger">Delete</button>
      </div>
    </div>
  </div>
  <script src="https://cdn.jsdelivr.net/npm/marked/marked.min.js"></script>
  <script src="/app.js"></script>
</body>
</html>`;

// ════════════════════════════════════════════════════════════
// CSS (inlined — no separate style.css file needed on disk)
// ════════════════════════════════════════════════════════════
const CSS = `
@import url('https://fonts.googleapis.com/css2?family=Rajdhani:wght@500;600;700&family=Inter:wght@400;500;600&display=swap');
*,*::before,*::after{margin:0;padding:0;box-sizing:border-box}
:root{--orange:#f97316;--orange-dim:#c2550e;--orange-glow:rgba(249,115,22,.18);--bg:#0a0a0a;--bg2:#111;--bg3:#1a1a1a;--bg4:#222;--border:#2a2a2a;--border-bright:#3a3a3a;--text:#ededec;--text-muted:#7a7a7a;--text-dim:#4a4a4a;--user-bg:#7c2d0e;--user-border:#c2550e;--ai-bg:#141414;--ai-border:#272727;--green:#22c55e;--red:#ef4444;--font-ui:'Rajdhani',sans-serif;--font-body:'Inter',-apple-system,sans-serif;--fs:19px;--radius:14px}
html,body{height:100%;overflow:hidden;background:var(--bg);color:var(--text);font-family:var(--font-body);font-size:var(--fs);-webkit-font-smoothing:antialiased}
.screen{display:none;width:100%;height:100dvh}
.screen.active{display:flex;flex-direction:column}
#homeScreen{position:relative;align-items:center;justify-content:flex-end;overflow:hidden}
.home-logo{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;object-position:center 20%;z-index:0}
.home-overlay{position:absolute;inset:0;background:linear-gradient(to bottom,transparent 30%,rgba(10,10,10,.55) 55%,rgba(10,10,10,.92) 75%,var(--bg) 100%);z-index:1}
.home-buttons{position:relative;z-index:2;width:100%;padding:0 28px 56px;display:flex;flex-direction:column;gap:14px}
.home-btn{width:100%;padding:17px 24px;border-radius:var(--radius);font-family:var(--font-ui);font-size:20px;font-weight:700;letter-spacing:2px;text-transform:uppercase;cursor:pointer;border:none;transition:transform .12s,opacity .12s}
.home-btn:active{transform:scale(.97)}
.home-btn:disabled{opacity:.35;cursor:not-allowed}
.home-btn.primary{background:var(--orange);color:#fff;box-shadow:0 0 30px rgba(249,115,22,.45)}
.home-btn.secondary{background:rgba(255,255,255,.07);color:var(--text);border:1px solid rgba(255,255,255,.12);backdrop-filter:blur(8px)}
#chatScreen{background:var(--bg)}
.chat-header{display:flex;align-items:center;justify-content:space-between;padding:10px 14px;background:var(--bg2);border-bottom:1px solid var(--border);flex-shrink:0;gap:8px}
.app-title{font-family:var(--font-ui);font-size:22px;font-weight:700;letter-spacing:4px;color:var(--orange);text-shadow:0 0 18px rgba(249,115,22,.5);flex:1;text-align:center}
.icon-btn{background:none;border:none;color:var(--text);cursor:pointer;padding:7px;border-radius:9px;display:flex;align-items:center;justify-content:center;transition:background .15s;flex-shrink:0}
.icon-btn:active{background:var(--bg4)}
.header-right{display:flex;align-items:center;gap:6px}
.turbo-btn{display:flex;align-items:center;gap:5px;background:var(--bg4);border:1px solid var(--border-bright);color:var(--text-muted);font-family:var(--font-ui);font-size:13px;font-weight:700;letter-spacing:1.5px;padding:6px 11px;border-radius:20px;cursor:pointer;transition:all .2s}
.turbo-btn.on{background:var(--orange-glow);border-color:var(--orange);color:var(--orange);box-shadow:0 0 12px rgba(249,115,22,.3)}
.messages{flex:1;overflow-y:auto;padding:16px 14px;display:flex;flex-direction:column;gap:10px;overscroll-behavior:contain}
.msg-row{display:flex;flex-direction:column;max-width:84%}
.msg-row.user{align-self:flex-end;align-items:flex-end}
.msg-row.ai{align-self:flex-start;align-items:flex-start}
.message{padding:11px 15px;border-radius:16px;font-size:var(--fs);line-height:1.55;word-break:break-word;overflow-wrap:break-word}
.message.user{background:var(--user-bg);border:1px solid var(--user-border);border-radius:16px 16px 4px 16px;color:#fff;white-space:pre-wrap}
.message.ai{background:var(--ai-bg);border:1px solid var(--ai-border);border-radius:16px 16px 16px 4px;color:var(--text)}
.message.ai h1{font-family:var(--font-ui);font-size:22px;color:var(--orange);margin:14px 0 6px;letter-spacing:1px}
.message.ai h2{font-family:var(--font-ui);font-size:19px;color:var(--orange);margin:12px 0 5px}
.message.ai h3{font-family:var(--font-ui);font-size:17px;color:#e0a060;margin:10px 0 4px}
.message.ai p{margin-bottom:8px}
.message.ai p:last-child{margin-bottom:0}
.message.ai ul,.message.ai ol{padding-left:20px;margin:6px 0}
.message.ai li{margin-bottom:4px}
.message.ai strong{color:var(--orange);font-weight:600}
.message.ai em{color:#b0b0b0;font-style:italic}
.message.ai hr{border:none;border-top:1px solid var(--border);margin:12px 0}
.message.ai blockquote{border-left:3px solid var(--orange);padding-left:10px;color:var(--text-muted);margin:8px 0}
.message.ai pre{background:#0d0d0d;border:1px solid var(--border);border-radius:8px;padding:10px 12px;overflow-x:auto;margin:8px 0;font-size:14px}
.message.ai code{font-family:'Courier New',monospace;font-size:14px;background:rgba(0,0,0,.35);padding:1px 5px;border-radius:4px}
.message.ai pre code{background:none;padding:0}
.message.ai table{width:100%;border-collapse:collapse;margin:10px 0;font-size:16px}
.message.ai th{background:var(--bg3);color:var(--orange);font-family:var(--font-ui);font-weight:600;padding:7px 10px;text-align:left;border:1px solid var(--border)}
.message.ai td{padding:6px 10px;border:1px solid var(--border)}
.message.ai tr:nth-child(even) td{background:rgba(255,255,255,.02)}
.provider-tag{font-size:11px;color:var(--text-dim);margin-top:3px;padding-left:4px}
.typing-indicator{background:var(--ai-bg);border:1px solid var(--ai-border);border-radius:16px 16px 16px 4px;padding:12px 16px;align-self:flex-start}
.typing-dots{display:flex;gap:5px;align-items:center}
.typing-dots span{width:8px;height:8px;background:var(--text-muted);border-radius:50%;animation:tdot 1.3s infinite}
.typing-dots span:nth-child(2){animation-delay:.22s}
.typing-dots span:nth-child(3){animation-delay:.44s}
@keyframes tdot{0%,60%,100%{opacity:.3;transform:translateY(0)}30%{opacity:1;transform:translateY(-5px)}}
.message.error{background:rgba(239,68,68,.1);border:1px solid rgba(239,68,68,.3);color:#fca5a5;border-radius:10px;font-size:15px;padding:10px 14px;align-self:flex-start}
.input-area{background:var(--bg2);border-top:1px solid var(--border);padding:8px 12px max(14px,env(safe-area-inset-bottom));flex-shrink:0}
.input-toolbar{display:flex;gap:8px;flex-wrap:wrap;margin-bottom:8px;align-items:center}
.tool-btn{background:var(--bg4);border:1px solid var(--border-bright);color:var(--text-muted);font-family:var(--font-body);font-size:13px;padding:6px 12px;border-radius:8px;cursor:pointer;transition:background .15s,color .15s;white-space:nowrap}
.tool-btn:active{background:var(--bg3);color:var(--text)}
.file-chip{display:inline-flex;align-items:center;gap:5px;background:rgba(249,115,22,.1);border:1px solid rgba(249,115,22,.25);border-radius:20px;padding:4px 10px;font-size:13px;color:var(--orange)}
.file-chip-remove{background:none;border:none;color:var(--orange-dim);cursor:pointer;font-size:14px;line-height:1;padding:0 0 0 2px}
.input-row{display:flex;gap:8px;align-items:flex-end}
#messageInput{flex:1;background:var(--bg4);border:1px solid var(--border-bright);border-radius:12px;color:var(--text);font-family:var(--font-body);font-size:var(--fs);line-height:1.45;padding:10px 14px;resize:none;min-height:46px;max-height:130px;overflow-y:auto;transition:border-color .15s}
#messageInput::placeholder{color:var(--text-dim)}
#messageInput:focus{outline:none;border-color:var(--orange)}
.send-btn{width:46px;height:46px;border-radius:12px;background:var(--orange);border:none;color:#fff;display:flex;align-items:center;justify-content:center;cursor:pointer;flex-shrink:0;transition:background .15s,transform .1s}
.send-btn:active{background:var(--orange-dim);transform:scale(.94)}
.send-btn:disabled{background:var(--bg4);color:var(--text-dim);cursor:not-allowed}
.sidebar{position:fixed;top:0;left:-320px;width:320px;height:100dvh;background:var(--bg2);border-right:1px solid var(--border);z-index:200;display:flex;flex-direction:column;transition:left .28s cubic-bezier(.4,0,.2,1)}
.sidebar.open{left:0}
.gear-panel{position:fixed;top:0;right:-320px;width:320px;height:100dvh;background:var(--bg2);border-left:1px solid var(--border);z-index:200;display:flex;flex-direction:column;transition:right .28s cubic-bezier(.4,0,.2,1)}
.gear-panel.open{right:0}
.panel-header{display:flex;justify-content:space-between;align-items:center;padding:16px 16px 14px;border-bottom:1px solid var(--border);font-family:var(--font-ui);font-size:19px;font-weight:700;letter-spacing:1px;color:var(--text);flex-shrink:0}
.close-btn{background:none;border:none;color:var(--text-muted);font-size:18px;cursor:pointer;padding:4px 6px;border-radius:6px}
.close-btn:active{background:var(--bg4)}
.chat-list{flex:1;overflow-y:auto;padding:8px}
.chat-item{display:flex;align-items:center;gap:10px;padding:11px 12px;border-radius:10px;cursor:pointer;margin-bottom:3px;transition:background .15s}
.chat-item:active{background:var(--bg3)}
.chat-item.current{background:var(--orange-glow);border:1px solid rgba(249,115,22,.2)}
.chat-item-info{flex:1;overflow:hidden}
.chat-item-name{font-size:16px;font-weight:500;color:var(--text);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.chat-item-meta{font-size:12px;color:var(--text-muted);margin-top:2px}
.chat-del-btn{background:none;border:none;color:var(--text-dim);font-size:16px;cursor:pointer;padding:5px 7px;border-radius:6px;flex-shrink:0;transition:color .15s}
.chat-del-btn:active{color:var(--red)}
.empty-state{text-align:center;color:var(--text-muted);font-size:15px;padding:32px 16px}
.key-list{flex:1;overflow-y:auto;padding:10px}
.key-section-label{font-family:var(--font-ui);font-size:13px;font-weight:700;letter-spacing:2px;color:var(--text-muted);padding:8px 4px 6px;text-transform:uppercase}
.key-section-label.turbo{color:var(--orange)}
.key-item{display:flex;align-items:center;gap:10px;padding:10px 12px;background:var(--bg3);border-radius:10px;margin-bottom:5px}
.key-dot{width:11px;height:11px;border-radius:50%;flex-shrink:0}
.key-dot.good{background:var(--green);box-shadow:0 0 6px var(--green)}
.key-dot.limited{background:var(--red);box-shadow:0 0 6px var(--red)}
.key-dot.no_key{background:var(--text-dim)}
.key-name{flex:1;font-size:15px;color:var(--text)}
.key-badge{font-family:var(--font-ui);font-size:12px;font-weight:700;letter-spacing:1px;padding:2px 8px;border-radius:10px}
.key-badge.good{color:var(--green);background:rgba(34,197,94,.1)}
.key-badge.limited{color:var(--red);background:rgba(239,68,68,.1)}
.key-badge.no_key{color:var(--text-dim);background:var(--bg4)}
.overlay{display:none;position:fixed;inset:0;background:rgba(0,0,0,.55);z-index:199;backdrop-filter:blur(2px)}
.overlay.active{display:block}
.modal-backdrop{display:none;position:fixed;inset:0;background:rgba(0,0,0,.7);z-index:300;align-items:flex-end;justify-content:center;padding:0 0 20px;backdrop-filter:blur(4px)}
.modal-backdrop.active{display:flex}
.modal{background:var(--bg3);border:1px solid var(--border-bright);border-radius:18px;padding:22px 20px 18px;width:calc(100% - 32px);max-width:420px}
.modal-title{font-family:var(--font-ui);font-size:20px;font-weight:700;color:var(--text);margin-bottom:14px}
.modal-body{font-size:16px;color:var(--text-muted);margin-bottom:18px}
.modal-input{width:100%;background:var(--bg4);border:1px solid var(--border-bright);border-radius:10px;color:var(--text);font-family:var(--font-body);font-size:var(--fs);padding:11px 14px;margin-bottom:16px}
.modal-input:focus{outline:none;border-color:var(--orange)}
.modal-actions{display:flex;gap:10px}
.modal-btn{flex:1;padding:13px;border-radius:11px;border:none;font-family:var(--font-ui);font-size:17px;font-weight:700;letter-spacing:1px;cursor:pointer;transition:opacity .15s}
.modal-btn:active{opacity:.8}
.modal-btn.cancel{background:var(--bg4);color:var(--text-muted)}
.modal-btn.confirm{background:var(--orange);color:#fff}
.modal-btn.danger{background:var(--red);color:#fff}
::-webkit-scrollbar{width:4px;height:4px}
::-webkit-scrollbar-track{background:transparent}
::-webkit-scrollbar-thumb{background:var(--bg4);border-radius:2px}
`;
