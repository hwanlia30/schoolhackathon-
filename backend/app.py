"""Convo Coach backend.

Serves the frontend and one API endpoint:
    POST /api/chat  { mode, context: {person, common, situation}, history, message }
    -> { reply }  or  { error }

Runs in MOCK mode (canned replies, no AI) when ANTHROPIC_API_KEY is not set,
so the frontend can be developed and demoed without a key.
"""

import os
import random
from pathlib import Path

from flask import Flask, jsonify, request, send_from_directory

FRONTEND_DIR = Path(__file__).resolve().parent.parent / "frontend"
MODEL = "claude-opus-5-5"
MODES = ("starters", "practice", "coach")
MAX_MESSAGE_CHARS = 2000
MAX_HISTORY = 30

app = Flask(__name__, static_folder=None)

MOCK_MODE = not os.environ.get("ANTHROPIC_API_KEY") or os.environ.get("MOCK") == "1"
client = None
if not MOCK_MODE:
    import anthropic

    client = anthropic.Anthropic()


# ---------- Prompts ----------

BASE_RULES = (
    "You are Convo Coach, a warm, encouraging helper for shy high school and college "
    "students who want to start a conversation with someone they'd like to get to know "
    "(a classmate, a new friend, a teammate). Keep everything friendly, respectful and "
    "age-appropriate. Never suggest pickup lines, manipulation, pressure, or anything "
    "that ignores the other person's comfort. Keep language simple and natural, the way "
    "real students talk."
)


def describe_context(ctx):
    parts = []
    if ctx.get("person"):
        parts.append(f"The person they want to talk to: {ctx['person']}")
    if ctx.get("common"):
        parts.append(f"What they have in common: {ctx['common']}")
    if ctx.get("situation"):
        parts.append(f"The situation: {ctx['situation']}")
    return "\n".join(parts) or "The student didn't share details about the other person."


def system_prompt(mode, ctx):
    details = describe_context(ctx)
    if mode == "starters":
        task = (
            "Write exactly 3 short conversation openers the student could say or text. "
            "Base them on what the two people have in common and the situation. Make each "
            "one different (e.g. a question, a compliment on something they did, an invite), "
            "easy to say out loud, and ending so the other person can reply easily.\n"
            "Reply with ONLY a numbered list, one opener per line, no intro or extra text:\n"
            "1. ...\n2. ...\n3. ..."
        )
    elif mode == "practice":
        name = ctx.get("person") or "the other person"
        task = (
            f"Role-play as {name} so the student can rehearse. Stay in character and reply "
            "like a real, friendly but normal student would: short (1-3 sentences), casual, "
            "sometimes asking a question back. Be realistic but kind, so the student builds "
            "confidence. Don't coach or break character unless the student says something "
            "hurtful or unsafe."
        )
    else:  # coach
        task = (
            "The student will share a message they are thinking of sending. Give kind, honest "
            "feedback in this format:\n"
            "What works: (1-2 short points)\n"
            "Try this: (1-2 small, specific improvements)\n"
            "Improved version: (the message rewritten, keeping their voice)\n"
            "Keep it short and end with one encouraging sentence."
        )
    return f"{BASE_RULES}\n\n{details}\n\n{task}"


# ---------- Request handling ----------

def clean_history(history):
    """Turn the frontend's history into valid alternating user/assistant messages."""
    messages = []
    if not isinstance(history, list):
        return messages
    for item in history[-MAX_HISTORY:]:
        if not isinstance(item, dict):
            continue
        role = item.get("role")
        role = "assistant" if role in ("assistant", "bot", "ai", "coach") else "user"
        content = str(item.get("content", "")).strip()[:MAX_MESSAGE_CHARS]
        if not content:
            continue
        if messages and messages[-1]["role"] == role:
            messages[-1]["content"] += "\n" + content  # merge back-to-back turns
        else:
            messages.append({"role": role, "content": content})
    while messages and messages[0]["role"] != "user":
        messages.pop(0)
    return messages


def ask_claude(mode, ctx, history, message):
    messages = clean_history(history)
    if messages and messages[-1]["role"] == "user":
        messages[-1]["content"] += "\n" + message
    else:
        messages.append({"role": "user", "content": message})

    response = client.beta.messages.create(
        model=MODEL,
        max_tokens=2000,
        system=system_prompt(mode, ctx),
        messages=messages,
        output_config={"effort": "low"},  # quick, chatty replies
        betas=["server-side-fallback-2026-07-01"],
        fallbacks="default",  # retry on another model if this one declines
    )
    if response.stop_reason == "refusal":
        return None
    text = "".join(block.text for block in response.content if block.type == "text").strip()
    return text or None


def mock_reply(mode, ctx, history):
    person = ctx.get("person") or "them"
    common = ctx.get("common") or "that"
    if mode == "starters":
        return (
            f"1. Hey! I noticed you're into {common} too. How did you get into it?\n"
            f"2. I've been looking for recommendations about {common}. Got any favorites?\n"
            "3. Want to sit together next time? It'd be fun to talk more."
        )
    if mode == "practice":
        return random.choice([
            "Oh hey! Yeah, I love that. What about you?",
            "Haha, that's so true. How long have you been into it?",
            f"Wait, really? Same! We should talk about it more sometime.",
            "That's cool! I didn't know you liked that too.",
        ])
    return (
        "What works: It's friendly and easy to reply to.\n"
        "Try this: Add a small question at the end so the conversation keeps going.\n"
        f"Improved version: Hey {person}! I saw you're into {common} too. What got you into it?\n"
        "You've got this, it's a great message! (mock mode)"
    )


@app.post("/api/chat")
def chat():
    data = request.get_json(silent=True) or {}
    mode = data.get("mode")
    if mode not in MODES:
        return jsonify(error=f"Unknown mode. Use one of: {', '.join(MODES)}"), 400

    ctx = data.get("context") or {}
    if not isinstance(ctx, dict):
        ctx = {}
    ctx = {k: str(ctx.get(k, "")).strip()[:300] for k in ("person", "common", "situation")}

    message = str(data.get("message", "")).strip()[:MAX_MESSAGE_CHARS]
    if not message:
        return jsonify(error="Message is empty."), 400

    history = data.get("history") or []

    if MOCK_MODE:
        return jsonify(reply=mock_reply(mode, ctx, history))

    try:
        reply = ask_claude(mode, ctx, history, message)
    except anthropic.RateLimitError:
        return jsonify(error="Rate limit reached, please wait a moment."), 429
    except anthropic.AuthenticationError:
        return jsonify(error="API key problem: check ANTHROPIC_API_KEY."), 500
    except anthropic.APIStatusError as e:
        app.logger.error("Claude API error: %s", e)
        return jsonify(error="The AI service returned an error."), 502
    except anthropic.APIConnectionError:
        return jsonify(error="Could not connect to the AI service."), 502

    if not reply:
        return jsonify(reply="Let's try a different angle. Could you rephrase that or add a bit more detail?")
    return jsonify(reply=reply)


# ---------- Frontend ----------

@app.get("/")
def index():
    return send_from_directory(FRONTEND_DIR, "index.html")


@app.get("/<path:filename>")
def static_files(filename):
    return send_from_directory(FRONTEND_DIR, filename)


if __name__ == "__main__":
    port = int(os.environ.get("PORT", 5050))  # 5000 is taken by AirPlay on macOS
    print(f"Convo Coach running at http://localhost:{port}", "(MOCK mode: no API key)" if MOCK_MODE else "")
    app.run(host="127.0.0.1", port=port, debug=False)
