/* ============================================================
   SCOOTER ARCHITECT — app.js
   All client-side logic: screens, chat, panels, modals.
   ============================================================ */

// ── STATE ─────────────────────────────────────────────────
let currentChatId = null;
let turboMode     = false;
let pendingFiles  = [];   // { name, content }
let isLoading     = false;
let deleteTarget  = null; // chatId pending deletion

// ── DOM REFS ──────────────────────────────────────────────
const $ = id => document.getElementById(id);

const homeScreen    = $('homeScreen');
const chatScreen    = $('chatScreen');
const continueBtn   = $('continueBtn');
const newChatBtn    = $('newChatBtn');
const messagesEl    = $('messages');
const messageInput  = $('messageInput');
const sendBtn       = $('sendBtn');
const hamburgerBtn  = $('hamburgerBtn');
const gearBtn       = $('gearBtn');
const turboBtn      = $('turboBtn');
const saveAsBtn     = $('saveAsBtn');
const attachBtn     = $('attachBtn');
const fileInput     = $('fileInput');
const sidebar       = $('sidebar');
const sidebarOverlay= $('sidebarOverlay');
const chatListEl    = $('chatList');
const gearPanel     = $('gearPanel');
const gearOverlay   = $('gearOverlay');
const keyListEl     = $('keyList');
const saveModal     = $('saveModal');
const saveNameInput = $('saveNameInput');
const saveCancelBtn = $('saveCancelBtn');
const saveConfirmBtn= $('saveConfirmBtn');
const deleteModal   = $('deleteModal');
const deleteModalBody=$('deleteModalBody');
const deleteCancelBtn=$('deleteCancelBtn');
const deleteConfirmBtn=$('deleteConfirmBtn');
const inputToolbar  = $('inputToolbar');

// ── MARKED CONFIG ─────────────────────────────────────────
marked.setOptions({ breaks: true, gfm: true });

// ============================================================
// INIT
// ============================================================
async function init() {
  try {
    const res  = await fetch('/api/chats/last');
    const data = await res.json();
    if (data.chatId && data.chat) {
      continueBtn.disabled = false;
      continueBtn._chat    = data.chat;
    }
  } catch {
    // server not ready yet — continue disabled is fine
  }
}

// ============================================================
// HOME SCREEN
// ============================================================
continueBtn.addEventListener('click', () => {
  if (!continueBtn._chat) return;
  loadChat(continueBtn._chat);
  showChat();
});

newChatBtn.addEventListener('click', async () => {
  try {
    const res  = await fetch('/api/chats', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'New Chat' })
    });
    const chat = await res.json();
    currentChatId = chat.id;
    messagesEl.innerHTML = '';
    showChat();
    messageInput.focus();
  } catch (err) {
    alert('Could not create chat. Is the server running?');
  }
});

// ============================================================
// SCREEN TRANSITIONS
// ============================================================
function showChat() {
  homeScreen.classList.remove('active');
  chatScreen.classList.add('active');
}

function showHome() {
  chatScreen.classList.remove('active');
  homeScreen.classList.add('active');
}

// ============================================================
// LOAD CHAT (restore full history)
// ============================================================
function loadChat(chat) {
  currentChatId        = chat.id;
  messagesEl.innerHTML = '';

  chat.messages.forEach(msg => {
    if (msg.role === 'user')      appendMessage('user', msg.content);
    else if (msg.role === 'assistant') appendMessage('ai', msg.content);
  });

  scrollBottom();
}

// ============================================================
// SEND MESSAGE
// ============================================================
async function sendMessage() {
  if (isLoading || !currentChatId) return;

  const text = messageInput.value.trim();
  if (!text && pendingFiles.length === 0) return;

  // Build full message content (text + file contents)
  let fullContent = text;
  if (pendingFiles.length > 0) {
    const fileDumps = pendingFiles
      .map(f => `\n\n---\nFile: ${f.name}\n---\n${f.content}`)
      .join('');
    fullContent = text + fileDumps;
  }

  // Display user bubble (show text + file names, not raw dump)
  const displayText = text + (pendingFiles.length > 0
    ? '\n\n📎 ' + pendingFiles.map(f => f.name).join(', ')
    : '');
  appendMessage('user', displayText);

  // Reset input
  messageInput.value = '';
  pendingFiles = [];
  clearFileChips();
  autoResize();

  // Show typing
  const typingEl = showTyping();
  setLoading(true);

  try {
    const res = await fetch('/api/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ chatId: currentChatId, message: fullContent, turbo: turboMode })
    });

    typingEl.remove();

    if (res.ok) {
      const data = await res.json();
      appendMessage('ai', data.content, data.provider);
    } else {
      const data = await res.json().catch(() => ({}));
      appendError(data.error || `Server error ${res.status}`);
    }
  } catch {
    typingEl.remove();
    appendError('Connection lost. Check that the server is running.');
  }

  setLoading(false);
  scrollBottom();
}

sendBtn.addEventListener('click', sendMessage);

messageInput.addEventListener('keydown', e => {
  if (e.key === 'Enter' && !e.shiftKey) {
    e.preventDefault();
    sendMessage();
  }
});

messageInput.addEventListener('input', autoResize);

function autoResize() {
  messageInput.style.height = 'auto';
  messageInput.style.height = Math.min(messageInput.scrollHeight, 130) + 'px';
}

function setLoading(on) {
  isLoading         = on;
  sendBtn.disabled  = on;
  messageInput.disabled = on;
}

// ============================================================
// MESSAGE RENDERING
// ============================================================
function appendMessage(role, content, provider = null) {
  const row = document.createElement('div');
  row.className = `msg-row ${role}`;

  const bubble = document.createElement('div');
  bubble.className = `message ${role}`;

  if (role === 'ai') {
    bubble.innerHTML = marked.parse(content);
  } else {
    // User messages: preserve newlines, escape HTML
    bubble.textContent = content;
    bubble.style.whiteSpace = 'pre-wrap';
  }

  row.appendChild(bubble);

  if (provider) {
    const tag = document.createElement('div');
    tag.className   = 'provider-tag';
    tag.textContent = `via ${provider}`;
    row.appendChild(tag);
  }

  messagesEl.appendChild(row);
}

function appendError(msg) {
  const el = document.createElement('div');
  el.className   = 'message error';
  el.textContent = '⚠ ' + msg;
  messagesEl.appendChild(el);
}

function showTyping() {
  const el = document.createElement('div');
  el.className = 'typing-indicator';
  el.innerHTML = '<div class="typing-dots"><span></span><span></span><span></span></div>';
  messagesEl.appendChild(el);
  scrollBottom();
  return el;
}

function scrollBottom() {
  messagesEl.scrollTop = messagesEl.scrollHeight;
}

// ============================================================
// TURBO TOGGLE
// ============================================================
turboBtn.addEventListener('click', () => {
  turboMode = !turboMode;
  turboBtn.classList.toggle('on', turboMode);
  turboBtn.title = turboMode ? 'Turbo ON — DeepSeek paid' : 'Turbo OFF — free pool';
});

// ============================================================
// SAVE AS (custom modal)
// ============================================================
saveAsBtn.addEventListener('click', () => {
  if (!currentChatId) return;
  saveNameInput.value = '';
  saveModal.classList.add('active');
  setTimeout(() => saveNameInput.focus(), 120);
});

saveCancelBtn.addEventListener('click', () => saveModal.classList.remove('active'));

saveConfirmBtn.addEventListener('click', saveCurrentChat);

saveNameInput.addEventListener('keydown', e => {
  if (e.key === 'Enter') saveCurrentChat();
  if (e.key === 'Escape') saveModal.classList.remove('active');
});

async function saveCurrentChat() {
  const name = saveNameInput.value.trim();
  if (!name) return;

  saveModal.classList.remove('active');

  try {
    await fetch(`/api/chats/${currentChatId}/save`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name })
    });
    // Refresh sidebar list if it's open
    if (sidebar.classList.contains('open')) loadSavedChats();
  } catch {
    // Silent fail — name will persist on next load anyway
  }
}

// ============================================================
// FILE ATTACH
// ============================================================
attachBtn.addEventListener('click', () => fileInput.click());

fileInput.addEventListener('change', async () => {
  const files = Array.from(fileInput.files);
  for (const file of files) {
    const content = await readFile(file);
    pendingFiles.push({ name: file.name, content });
    addFileChip(file.name, pendingFiles.length - 1);
  }
  fileInput.value = '';
});

function readFile(file) {
  return new Promise((resolve, reject) => {
    const TEXT = /\.(js|ts|jsx|tsx|py|html|css|json|md|txt|yaml|yml|sh|env|sql|xml|csv|java|go|rb|php|rs|c|cpp|h|swift|kt|vue|svelte)$/i;
    if (file.type.startsWith('text/') || TEXT.test(file.name)) {
      const r = new FileReader();
      r.onload  = e => resolve(e.target.result);
      r.onerror = () => resolve(`[Could not read: ${file.name}]`);
      r.readAsText(file);
    } else {
      resolve(`[Binary file: ${file.name}]`);
    }
  });
}

function addFileChip(name, index) {
  const chip = document.createElement('div');
  chip.className    = 'file-chip';
  chip.dataset.index= index;
  chip.innerHTML    = `📄 ${escHtml(name)} <button class="file-chip-remove" data-i="${index}">✕</button>`;
  chip.querySelector('.file-chip-remove').addEventListener('click', e => {
    const i = parseInt(e.target.dataset.i);
    pendingFiles.splice(i, 1);
    clearFileChips();
    pendingFiles.forEach((f, idx) => addFileChip(f.name, idx));
  });
  inputToolbar.appendChild(chip);
}

function clearFileChips() {
  document.querySelectorAll('.file-chip').forEach(el => el.remove());
}

// ============================================================
// SIDEBAR — saved chats
// ============================================================
hamburgerBtn.addEventListener('click', () => {
  sidebar.classList.add('open');
  sidebarOverlay.classList.add('active');
  loadSavedChats();
});

$('closeSidebar').addEventListener('click',  closeSidebar);
sidebarOverlay.addEventListener('click',     closeSidebar);

function closeSidebar() {
  sidebar.classList.remove('open');
  sidebarOverlay.classList.remove('active');
}

async function loadSavedChats() {
  chatListEl.innerHTML = '';
  try {
    const res   = await fetch('/api/chats');
    const chats = await res.json();

    if (chats.length === 0) {
      chatListEl.innerHTML = '<div class="empty-state">No saved chats yet</div>';
      return;
    }

    chats.forEach(chat => {
      const item = document.createElement('div');
      item.className = 'chat-item' + (chat.id === currentChatId ? ' current' : '');

      const date = new Date(chat.updatedAt).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });

      item.innerHTML = `
        <div class="chat-item-info">
          <div class="chat-item-name">${escHtml(chat.name)}</div>
          <div class="chat-item-meta">${date} · ${chat.messageCount} msg${chat.messageCount !== 1 ? 's' : ''}</div>
        </div>
        <button class="chat-del-btn" title="Delete">🗑</button>
      `;

      // Load chat on click (but not on delete btn)
      item.addEventListener('click', async e => {
        if (e.target.closest('.chat-del-btn')) return;
        try {
          const r    = await fetch(`/api/chats/${chat.id}`);
          const full = await r.json();
          loadChat(full);
          showChat();
          closeSidebar();
        } catch { /* ignore */ }
      });

      // Delete
      item.querySelector('.chat-del-btn').addEventListener('click', e => {
        e.stopPropagation();
        openDeleteModal(chat.id, chat.name);
      });

      chatListEl.appendChild(item);
    });
  } catch {
    chatListEl.innerHTML = '<div class="empty-state">Could not load chats</div>';
  }
}

// ============================================================
// DELETE MODAL
// ============================================================
function openDeleteModal(chatId, chatName) {
  deleteTarget       = chatId;
  deleteModalBody.textContent = `"${chatName}" will be permanently deleted.`;
  deleteModal.classList.add('active');
}

deleteCancelBtn.addEventListener('click',  () => deleteModal.classList.remove('active'));
deleteConfirmBtn.addEventListener('click', async () => {
  if (!deleteTarget) return;
  deleteModal.classList.remove('active');
  try {
    await fetch(`/api/chats/${deleteTarget}`, { method: 'DELETE' });
    if (deleteTarget === currentChatId) {
      currentChatId = null;
      messagesEl.innerHTML = '';
    }
    deleteTarget = null;
    loadSavedChats();
  } catch { deleteTarget = null; }
});

// ============================================================
// GEAR PANEL — key status
// ============================================================
gearBtn.addEventListener('click', () => {
  gearPanel.classList.add('open');
  gearOverlay.classList.add('active');
  loadKeyStatuses();
});

$('closeGear').addEventListener('click', closeGear);
gearOverlay.addEventListener('click',   closeGear);

function closeGear() {
  gearPanel.classList.remove('open');
  gearOverlay.classList.remove('active');
}

async function loadKeyStatuses() {
  keyListEl.innerHTML = '';
  try {
    const res  = await fetch('/api/keys/status');
    const keys = await res.json();

    const free  = keys.filter(k => !k.turbo);
    const turbo = keys.filter(k =>  k.turbo);

    // Free pool section
    const freeLabel = document.createElement('div');
    freeLabel.className   = 'key-section-label';
    freeLabel.textContent = 'Free Pool';
    keyListEl.appendChild(freeLabel);
    free.forEach(k => keyListEl.appendChild(buildKeyItem(k)));

    // Turbo section
    if (turbo.length > 0) {
      const turboLabel = document.createElement('div');
      turboLabel.className   = 'key-section-label turbo';
      turboLabel.textContent = '⚡ Turbo Pool';
      turboLabel.style.marginTop = '14px';
      keyListEl.appendChild(turboLabel);
      turbo.forEach(k => keyListEl.appendChild(buildKeyItem(k)));
    }
  } catch {
    keyListEl.innerHTML = '<div class="empty-state">Could not load key status</div>';
  }
}

function buildKeyItem(key) {
  const item = document.createElement('div');
  item.className = 'key-item';

  const statusMap = {
    good:    { dot: 'good',    badge: 'GOOD',    label: 'good' },
    limited: { dot: 'limited', badge: 'LIMIT',   label: 'limited' },
    no_key:  { dot: 'no_key',  badge: 'NO KEY',  label: 'no_key' }
  };
  const s = statusMap[key.status] || statusMap.no_key;

  item.innerHTML = `
    <div class="key-dot ${s.dot}"></div>
    <div class="key-name">${escHtml(key.name)}</div>
    <div class="key-badge ${s.label}">${s.badge}</div>
  `;
  return item;
}

// ============================================================
// HELPERS
// ============================================================
function escHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

// ============================================================
// BOOT
// ============================================================
init();
