// Convo Coach frontend
// API contract (do not change):
//   POST /api/chat  { mode, context: {person, common, situation}, history, message }
//   -> { reply }  or  { error }

const API_URL = "/api/chat";
const REQUEST_TIMEOUT_MS = 30000;
const PRACTICE_TURNS_FOR_CONFIDENCE = 3;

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
    help: "Paste the message you're thinking of sending and get kind, honest feedback before you hit send.",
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
  lastRequest: null,
};

// ---------- Elements ----------
const $ = (id) => document.getElementById(id);
const els = {
  person: $("person"),
  common: $("common"),
  situation: $("situation"),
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

// ---------- Context (saved so a refresh doesn't lose it) ----------
["person", "common", "situation"].forEach((key) => {
  const saved = localStorage.getItem("cc-" + key);
  if (saved) els[key].value = saved;
  els[key].addEventListener("input", () => localStorage.setItem("cc-" + key, els[key].value));
});

function getContext() {
  return {
    person: els.person.value.trim(),
    common: els.common.value.trim(),
    situation: els.situation.value.trim(),
  };
}

// ---------- Mode switching ----------
function setMode(mode) {
  state.mode = mode;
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
    renderStarters(msg.content);
  } else if (state.mode === "coach") {
    addBubble("ai feedback", "Coach's feedback", msg.content);
  } else {
    addBubble("ai", els.person.value.trim() || "Them", msg.content);
  }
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

function renderStarters(reply) {
  const openers = parseStarters(reply);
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
    document.execCommand("copy");
    ta.remove();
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

function showError(title, detail) {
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
  retry.addEventListener("click", () => {
    div.remove();
    if (state.lastRequest) sendRequest(state.lastRequest);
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
    ". The hardest part is already done. Take a breath and go for it! 💪";
  state.showConfidence = true;
  updatePracticeUI();
  scrollToBottom();
}

els.donePractice.addEventListener("click", showConfidence);

// ---------- Sending ----------
els.form.addEventListener("submit", (e) => {
  e.preventDefault();
  if (state.loading) return;

  const ctx = getContext();
  let message = els.input.value.trim();
  let display = message;

  if (state.mode === "starters") {
    if (!ctx.person && !ctx.common && !ctx.situation) {
      showToast("Add a little about the person first 🌱");
      els.person.focus();
      return;
    }
    if (!message) {
      message = "Give me 3 conversation starters.";
      display = "Give me 3 conversation starters ✨";
    }
  } else if (!message) {
    showToast(state.mode === "coach" ? "Type the message you want feedback on ✍️" : "Type something to say 💬");
    els.input.focus();
    return;
  }

  // If the last message failed and the user moved on, drop it from the AI's history
  const hist = state.history[state.mode];
  if (state.lastRequest && state.lastRequest.mode === state.mode && hist.length && hist[hist.length - 1].role === "user") {
    hist.pop();
  }
  state.lastRequest = null;

  const request = {
    mode: state.mode,
    context: ctx,
    history: state.history[state.mode].map(({ role, content }) => ({ role, content })),
    message,
    display,
  };

  state.history[state.mode].push({ role: "user", content: message, display });
  renderMessage({ role: "user", content: message, display });
  els.input.value = "";
  autosize();
  sendRequest(request);
});

async function sendRequest(request) {
  state.lastRequest = request;
  setLoading(true);
  showTyping();

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

  try {
    const res = await fetch(API_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        mode: request.mode,
        context: request.context,
        history: request.history,
        message: request.message,
      }),
      signal: controller.signal,
    });

    let data = null;
    try {
      data = await res.json();
    } catch {
      /* not JSON */
    }

    hideTyping();

    if (data && data.error) {
      showError("Your coach hit a snag", friendlyBackendError(data.error));
      return;
    }
    if (!res.ok || !data || typeof data.reply !== "string") {
      showError("Something went wrong on our side", httpMessage(res.status));
      return;
    }

    // Only keep the reply if the user is still on the same mode's conversation
    state.history[request.mode].push({ role: "assistant", content: data.reply });
    if (state.mode === request.mode) renderMessage({ role: "assistant", content: data.reply });

    if (request.mode === "practice") {
      state.practiceTurns += 1;
      if (state.practiceTurns === PRACTICE_TURNS_FOR_CONFIDENCE) showConfidence();
      updatePracticeUI();
    }
    state.lastRequest = null;
    scrollToBottom();
  } catch (err) {
    hideTyping();
    if (err.name === "AbortError") {
      showError("That took too long", "Your coach is thinking extra hard. Give it another try in a moment.");
    } else {
      showError(
        "Can't reach Convo Coach",
        "Check your internet connection, or make sure the server is running (cd backend && python3 app.py)."
      );
    }
  } finally {
    clearTimeout(timer);
    setLoading(false);
  }
}

function friendlyBackendError(error) {
  const e = String(error).toLowerCase();
  if (e.includes("rate") || e.includes("429")) return "Lots of people are chatting right now. Wait a few seconds and try again.";
  if (e.includes("key") || e.includes("auth")) return "The AI isn't set up correctly yet (API key problem). Ask your team to check the backend.";
  if (e.includes("mode")) return "That mode isn't available right now. Try another one.";
  return "Something unexpected happened. Try again in a moment.";
}

function httpMessage(status) {
  if (status === 404) return "The chat service couldn't be found. Make sure you opened the app from the backend server.";
  if (status === 429) return "Lots of people are chatting right now. Wait a few seconds and try again.";
  if (status >= 500) return "The server had a hiccup. Try again in a moment.";
  return "We got an unexpected answer from the server. Try again in a moment.";
}

function setLoading(on) {
  state.loading = on;
  els.send.disabled = on;
}

// ---------- Reset ----------
els.reset.addEventListener("click", () => {
  state.history[state.mode] = [];
  if (state.mode === "practice") {
    state.practiceTurns = 0;
    state.showConfidence = false;
  }
  state.lastRequest = null;
  renderAll();
  showToast("Fresh start 🌱");
});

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

setMode("starters");
