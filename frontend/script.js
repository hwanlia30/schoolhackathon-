// Convo Coach frontend
// Both endpoints accept { mode, context, history, message }.
// Replies include { reply, advice, demo } and starters include a three-item array.

const API_URL = "/api/chat";
const REQUEST_TIMEOUT_MS = 30000;
const PRACTICE_TURNS_FOR_CONFIDENCE = 3;
const CONTEXT_KEYS = ["person", "common", "situation", "relationship", "personality", "tone"];
const SESSION_KEY = "convo-coach-session-v1";

const MODES = {
  starters: {
    title: "✨ Conversation starters",
    help: "Tell us who you want to talk to, then tap the button. You'll get 3 openers you can copy.",
    placeholder: "Anything extra? (optional)",
    send: "Get 3 starters",
    typing: "Thinking up some openers…",
    emptyIcon: "✨",
    emptyText: "Tell us a little about the person, then get 3 friendly ways to say hi.",
  },
  practice: {
    title: "🎭 Practice chat",
    help: "Convo Coach plays the other person so you can rehearse. No pressure, it's just practice!",
    placeholder: "Say hi like you would in real life…",
    send: "Send",
    typing: "They're typing…",
    emptyIcon: "🎭",
    emptyText: "Start the conversation the way you'd like to in real life. You can't mess this up.",
  },
  coach: {
    title: "🧭 Message coach",
    help: "Check a draft or ask what to say next. Your coach remembers this mode's conversation.",
    placeholder: "Paste or type the message you want to send…",
    send: "Get feedback",
    typing: "Reading your message…",
    emptyIcon: "🧭",
    emptyText: "Not sure about your message? Drop it here and your coach will help you polish it.",
  },
};

// ---------- State ----------
const state = {
  mode: "starters",
  history: { starters: [], practice: [], coach: [] }, // [{role: "user"|"assistant", content}]
  practiceTurns: 0,
  loading: false,
  active: null,
  failed: { starters: null, practice: null, coach: null },
  drafts: { starters: "", practice: "", coach: "" },
  showConfidence: false,
};

// ---------- Elements ----------
const $ = (id) => document.getElementById(id);
const els = {
  person: $("person"),
  common: $("common"),
  situation: $("situation"),
  relationship: $("relationship"),
  personality: $("personality"),
  tone: $("tone"),
  serviceStatus: $("service-status"),
  clearSession: $("clear-session"),
  messages: $("messages"),
  form: $("composer"),
  input: $("message"),
  send: $("send"),
  reset: $("reset"),
  title: $("mode-title"),
  help: $("mode-help"),
  confidence: $("confidence"),
  confidenceText: $("confidence-text"),
  donePractice: $("done-practice"),
  toast: $("toast"),
};
const modeButtons = document.querySelectorAll(".mode");

// ---------- Current-tab session only; no permanent conversation storage ----------
function recentHistory(history) {
  const selected = [];
  let size = 0;
  for (const entry of history.slice(-20).reverse()) {
    if (size + entry.content.length > 24000) break;
    selected.unshift(entry);
    size += entry.content.length;
  }
  return selected;
}

function saveSession() {
  try {
    sessionStorage.setItem(SESSION_KEY, JSON.stringify({
      context: getContext(), mode: state.mode,
      history: Object.fromEntries(Object.entries(state.history).map(([mode, history]) => [mode, recentHistory(history.filter((msg) => !msg.pending))])),
      practiceTurns: state.practiceTurns, showConfidence: state.showConfidence,
    }));
  } catch { /* Storage can be disabled or full; the app still works in memory. */ }
}

function restoreSession() {
  try {
    // Remove values saved permanently by the previous frontend version.
    ["person", "common", "situation"].forEach((key) => localStorage.removeItem("cc-" + key));
  } catch { /* Private browsing can block storage. */ }
  try {
    const saved = JSON.parse(sessionStorage.getItem(SESSION_KEY) || "null");
    if (!saved) return;
    CONTEXT_KEYS.forEach((key) => {
      if (typeof saved.context?.[key] === "string") els[key].value = saved.context[key].slice(0, els[key].maxLength > 0 ? els[key].maxLength : 100);
    });
    for (const mode of Object.keys(MODES)) {
      const history = saved.history?.[mode];
      if (Array.isArray(history)) {
        state.history[mode] = recentHistory(history.filter((msg) =>
          ["user", "assistant"].includes(msg?.role) && typeof msg.content === "string" && msg.content.length > 0 && msg.content.length <= 4000
        ).map((msg) => ({ role: msg.role, content: msg.content,
          advice: typeof msg.advice === "string" ? msg.advice.slice(0, 1200) : "",
          starters: validStarters(msg.starters) ? msg.starters : undefined,
        })));
      }
    }
    if (Object.hasOwn(MODES, saved.mode)) state.mode = saved.mode;
    state.practiceTurns = Number.isInteger(saved.practiceTurns) && saved.practiceTurns >= 0 ? saved.practiceTurns : 0;
    state.showConfidence = saved.showConfidence === true;
  } catch { /* Invalid saved data should not prevent startup. */ }
}

CONTEXT_KEYS.forEach((key) => els[key].addEventListener("input", saveSession));

function getContext() {
  return Object.fromEntries(CONTEXT_KEYS.map((key) => [key, els[key].value.trim()]));
}

// ---------- Mode switching ----------
function setMode(mode) {
  state.drafts[state.mode] = els.input.value;
  state.mode = mode;
  els.input.value = state.drafts[mode];
  autosize();
  const cfg = MODES[mode];
  modeButtons.forEach((btn) => {
    const on = btn.dataset.mode === mode;
    btn.classList.toggle("active", on);
    btn.setAttribute("aria-selected", on);
  });
  els.title.textContent = cfg.title;
  els.help.textContent = cfg.help;
  els.input.placeholder = cfg.placeholder;
  els.send.textContent = cfg.send;
  renderAll();
  saveSession();
}

modeButtons.forEach((btn) => btn.addEventListener("click", () => setMode(btn.dataset.mode)));

// ---------- Rendering ----------
function renderAll() {
  els.messages.innerHTML = "";
  const history = state.history[state.mode];
  if (history.length === 0) {
    renderEmpty();
  } else {
    history.forEach((msg) => renderMessage(msg));
  }
  if (state.active?.request.mode === state.mode) showTyping();
  const failure = state.failed[state.mode];
  if (failure) showError(failure.title, failure.detail, failure.request);
  updatePracticeUI();
  scrollToBottom();
}

function renderEmpty() {
  const cfg = MODES[state.mode];
  const div = document.createElement("div");
  div.className = "empty";
  div.innerHTML = `<span class="big">${cfg.emptyIcon}</span>`;
  const p = document.createElement("p");
  p.textContent = cfg.emptyText;
  div.appendChild(p);
  els.messages.appendChild(div);
}

function clearEmpty() {
  const empty = els.messages.querySelector(".empty");
  if (empty) empty.remove();
}

function renderMessage(msg) {
  clearEmpty();
  if (msg.role === "user") {
    // In Starters mode the request is just a button press, so show a short label.
    const text = state.mode === "starters" ? msg.display || msg.content : msg.content;
    addBubble("user", state.mode === "coach" ? "Your draft" : "You", text);
    return;
  }
  if (state.mode === "starters") {
    renderStarters(msg.content, msg.starters);
  } else if (state.mode === "coach") {
    addBubble("ai feedback", "Coach's feedback", msg.content);
  } else {
    addBubble("ai", els.person.value.trim() || "Them", msg.content);
  }
  if (msg.advice) addBubble("ai advice", "Try this next", msg.advice);
}

function addBubble(kind, who, text) {
  const div = document.createElement("div");
  div.className = "bubble " + kind;
  const label = document.createElement("span");
  label.className = "who";
  label.textContent = who;
  div.appendChild(label);
  div.appendChild(document.createTextNode(text));
  els.messages.appendChild(div);
  return div;
}

// Split the AI's reply into separate openers.
// Handles "1. ...", "1) ...", "- ...", "• ...", or one opener per line/paragraph.
function parseStarters(reply) {
  const text = String(reply).trim();
  const lines = text.split(/\n+/).map((l) => l.trim()).filter(Boolean);

  const listItem = /^(?:\d+[.)]|[-*•])\s+/;
  const items = [];
  lines.forEach((line) => {
    if (listItem.test(line)) {
      items.push(line.replace(listItem, ""));
    } else if (items.length > 0 && !/:$/.test(line)) {
      // continuation of the previous list item
      items[items.length - 1] += " " + line;
    }
  });

  let openers = items.length >= 2 ? items : lines.filter((l) => !/:$/.test(l));
  openers = openers
    .map((o) => o.replace(/^\*\*(.+?)\*\*:?\s*/, "").replace(/^["“](.*)["”]$/, "$1").trim())
    .filter(Boolean);
  return openers.length ? openers : [text];
}

function validStarters(items) {
  return Array.isArray(items) && items.length === 3 && items.every((item) => typeof item === "string" && item.trim() && item.length <= 500);
}

function renderStarters(reply, starters) {
  const openers = validStarters(starters) ? starters : parseStarters(reply).slice(0, 3);
  const wrap = document.createElement("div");
  wrap.className = "starters";

  openers.forEach((opener, i) => {
    const card = document.createElement("div");
    card.className = "starter";

    const num = document.createElement("span");
    num.className = "starter-num";
    num.textContent = i + 1;

    const p = document.createElement("p");
    p.className = "starter-text";
    p.textContent = opener;

    const actions = document.createElement("div");
    actions.className = "starter-actions";

    const copy = document.createElement("button");
    copy.type = "button";
    copy.className = "ghost small";
    copy.textContent = "📋 Copy";
    copy.addEventListener("click", () => copyText(opener, copy));

    const practice = document.createElement("button");
    practice.type = "button";
    practice.className = "ghost small";
    practice.textContent = "🎭 Practice";
    practice.title = "Rehearse this opener in Practice mode";
    practice.addEventListener("click", () => {
      setMode("practice");
      els.input.value = opener;
      autosize();
      els.input.focus();
    });

    actions.append(copy, practice);
    card.append(num, p, actions);
    wrap.appendChild(card);
  });

  els.messages.appendChild(wrap);
}

async function copyText(text, button) {
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    // Fallback for browsers that block the clipboard API
    const ta = document.createElement("textarea");
    ta.value = text;
    document.body.appendChild(ta);
    ta.select();
    let copied = false;
    try { copied = document.execCommand("copy"); } catch { /* Browser disallows copying. */ }
    ta.remove();
    if (!copied) {
      showToast("Copy was blocked. Select the opener text and copy it manually.");
      return;
    }
  }
  button.textContent = "✅ Copied!";
  button.classList.add("copied");
  showToast("Copied! Now go say hi 👋");
  setTimeout(() => {
    button.textContent = "📋 Copy";
    button.classList.remove("copied");
  }, 1800);
}

function showTyping() {
  clearEmpty();
  const div = document.createElement("div");
  div.className = "typing";
  div.id = "typing";
  div.innerHTML = "<span></span><span></span><span></span>";
  const em = document.createElement("em");
  em.textContent = MODES[state.mode].typing;
  div.appendChild(em);
  els.messages.appendChild(div);
  scrollToBottom();
}

function hideTyping() {
  const t = $("typing");
  if (t) t.remove();
}

function showError(title, detail, request) {
  const div = document.createElement("div");
  div.className = "error";
  div.innerHTML = `<span aria-hidden="true">😕</span>`;
  const body = document.createElement("div");
  const strong = document.createElement("strong");
  strong.textContent = title;
  const p = document.createElement("p");
  p.textContent = detail;
  const retry = document.createElement("button");
  retry.type = "button";
  retry.className = "ghost small";
  retry.textContent = "↻ Try again";
  retry.disabled = state.loading;
  retry.addEventListener("click", () => {
    if (state.loading || state.failed[request.mode]?.request !== request) return;
    sendRequest(request);
  });
  body.append(strong, p, retry);
  div.appendChild(body);
  els.messages.appendChild(div);
  scrollToBottom();
}

function scrollToBottom() {
  els.messages.scrollTop = els.messages.scrollHeight;
}

let toastTimer;
function showToast(text) {
  els.toast.textContent = text;
  els.toast.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (els.toast.hidden = true), 2200);
}

// ---------- Practice confidence ----------
function updatePracticeUI() {
  const inPractice = state.mode === "practice";
  els.donePractice.hidden = !(inPractice && state.practiceTurns >= 1 && !state.showConfidence);
  els.confidence.hidden = !(inPractice && state.showConfidence);
}

function showConfidence() {
  const name = els.person.value.trim();
  const n = state.practiceTurns;
  els.confidenceText.textContent =
    `You just practiced ${n} message${n === 1 ? "" : "s"}` +
    (name ? ` with ${name}` : "") +
    ". Take a breath and try a small hello when you both feel comfortable. 💪";
  state.showConfidence = true;
  updatePracticeUI();
  saveSession();
  scrollToBottom();
}

els.donePractice.addEventListener("click", showConfidence);

// ---------- Sending ----------
els.form.addEventListener("submit", (e) => {
  e.preventDefault();
  if (state.loading) return;
  const context = getContext();
  let message = els.input.value.trim();
  if (state.mode === "starters") {
    if (!Object.values(context).some(Boolean) && !message) {
      showToast("Add a little about the person first 🌱");
      els.person.focus();
      return;
    }
    message ||= "Give me 3 conversation starters.";
  } else if (!message) {
    showToast(state.mode === "coach" ? "Type a draft or ask for advice ✍️" : "Type something to say 💬");
    els.input.focus();
    return;
  }

  // A failed message stays visible until retried or replaced, but never goes to the AI twice.
  state.history[state.mode] = state.history[state.mode].filter((msg) => !msg.pending);
  const request = {
    mode: state.mode, context, message,
    history: recentHistory(state.history[state.mode]).map(({ role, content }) => ({ role, content })),
  };
  state.history[state.mode].push({ role: "user", content: message, pending: true });
  els.input.value = "";
  state.drafts[state.mode] = "";
  autosize();
  sendRequest(request);
});

function failRequest(request, title, detail) {
  state.failed[request.mode] = { request, title, detail };
}

async function sendRequest(request) {
  if (state.loading) return;
  state.failed[request.mode] = null;
  const active = { request, controller: new AbortController() };
  state.active = active;
  setLoading(true);
  renderAll();
  const timer = setTimeout(() => active.controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    const res = await fetch(request.mode === "starters" ? "/api/starters" : API_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(request),
      signal: active.controller.signal,
    });
    let data;
    try { data = await res.json(); } catch { /* A proxy may return an HTML error page. */ }
    if (state.active !== active) return;
    if (!res.ok || data?.error) {
      failRequest(request, "Your coach hit a snag", friendlyBackendError(data?.code, res.status));
      return;
    }
    if (typeof data?.reply !== "string" || !data.reply.trim() ||
        typeof data.demo !== "boolean" || (request.mode === "starters" && !validStarters(data.starters))) {
      failRequest(request, "The answer was incomplete", "Please try again to get a complete response.");
      return;
    }
    updateServiceStatus(data.demo);
    const history = state.history[request.mode];
    if (history.at(-1)?.pending) delete history.at(-1).pending;
    history.push({ role: "assistant", content: data.reply, starters: data.starters, advice: data.advice });
    state.history[request.mode] = recentHistory(history);
    if (request.mode === "practice") {
      state.practiceTurns += 1;
      if (state.practiceTurns === PRACTICE_TURNS_FOR_CONFIDENCE) showConfidence();
    }
    saveSession();
  } catch (error) {
    if (state.active !== active) return;
    failRequest(request, error.name === "AbortError" ? "That took too long" : "Can't reach Convo Coach",
      error.name === "AbortError" ? "Give it another try in a moment." : "Check your connection and try again. The coach may be temporarily offline.");
  } finally {
    clearTimeout(timer);
    // Reset may already have started a different request. Never touch its state.
    if (state.active === active) {
      state.active = null;
      setLoading(false);
      renderAll();
    }
  }
}

function friendlyBackendError(code, status) {
  const messages = {
    VALIDATION: "Check your context and message lengths, then try again. You can start over if the chat is too long.",
    RATE_LIMIT: "Lots of messages at once! Wait a minute, then try again.",
    AI_RATE_LIMIT: "The AI is busy or its credits are used up. Try later or ask the team to check billing.",
    AI_AUTH: "The AI connection needs attention. Ask the team to check its server API key and model access.",
    AI_TIMEOUT: "The coach took too long. Please try again in a moment.",
    AI_REFUSAL: "Try describing a respectful, everyday conversation you would like help with.",
    TOO_LARGE: "Please shorten your message or start a new conversation.",
  };
  if (messages[code]) return messages[code];
  if (status === 404) return "The chat service could not be found. Open the app from its server address.";
  if (status === 429) return messages.RATE_LIMIT;
  return "The coach could not answer. Please try again in a moment.";
}

function setLoading(on) {
  state.loading = on;
  els.send.disabled = on;
  els.form.setAttribute("aria-busy", String(on));
  els.messages.querySelectorAll(".error button").forEach((button) => { button.disabled = on; });
}

function cancelActive() {
  const active = state.active;
  state.active = null;
  active?.controller.abort();
  setLoading(false);
}

// ---------- Reset ----------
els.reset.addEventListener("click", () => {
  if (state.active?.request.mode === state.mode) cancelActive();
  state.history[state.mode] = [];
  state.failed[state.mode] = null;
  state.drafts[state.mode] = "";
  els.input.value = "";
  autosize();
  if (state.mode === "practice") {
    state.practiceTurns = 0;
    state.showConfidence = false;
  }
  saveSession();
  renderAll();
  showToast("Fresh start 🌱");
});

els.clearSession.addEventListener("click", () => {
  cancelActive();
  CONTEXT_KEYS.forEach((key) => { els[key].value = ""; });
  for (const mode of Object.keys(MODES)) {
    state.history[mode] = [];
    state.failed[mode] = null;
    state.drafts[mode] = "";
  }
  state.practiceTurns = 0;
  state.showConfidence = false;
  els.input.value = "";
  setMode("starters");
  try { sessionStorage.removeItem(SESSION_KEY); } catch { /* Storage is optional. */ }
  showToast("Session data cleared");
});

// ---------- Service status ----------
function updateServiceStatus(demo) {
  els.serviceStatus.dataset.mode = demo ? "demo" : "live";
  els.serviceStatus.textContent = demo
    ? "Demo mode · Context-based sample responses, not AI-generated."
    : "AI mode · Your messages are sent to OpenAI for suggestions. Avoid sharing private details.";
}

async function checkService() {
  try {
    const res = await fetch("/api/health", { signal: AbortSignal.timeout(5000), cache: "no-store" });
    const data = await res.json();
    if (!res.ok || typeof data.demo !== "boolean") throw new Error("Unavailable");
    updateServiceStatus(data.demo);
  } catch {
    els.serviceStatus.dataset.mode = "offline";
    els.serviceStatus.textContent = "Coach connection unavailable. You can try sending again in a moment.";
  }
}

// ---------- Textarea niceties ----------
function autosize() {
  els.input.style.height = "auto";
  els.input.style.height = Math.min(els.input.scrollHeight, 160) + "px";
}
els.input.addEventListener("input", autosize);
els.input.addEventListener("keydown", (e) => {
  if (e.key === "Enter" && !e.shiftKey) {
    e.preventDefault();
    els.form.requestSubmit();
  }
});

restoreSession();
setMode(state.mode);
if (state.showConfidence) showConfidence();
checkService();
