# Convo Coach — Phoenix Spark 2.0

A conversation helper for the **human connection** challenge: “How might we make it easier to take the first step toward a conversation with someone we'd like to know?”

- **Starters:** three personalized openers, with Copy and Practice buttons.
- **Practice:** rehearse with a simulated conversation partner and get a next-step tip.
- **Coach:** get feedback on a draft or ask a follow-up question.
- Optional relationship, personality, and tone preferences tailor suggestions.

The original HTML/CSS/JavaScript frontend is served by a Node.js/Express backend. No database, frontend build step, or account is required.

**Which server should I run?** Use the Node commands below for this version. The team’s earlier Flask/Claude files (`backend/app.py` and `backend/requirements.txt`) are preserved for reference. That server has a different API and cannot run the updated interface. The [earlier Python version](https://github.com/hwanlia30/schoolhackathon-/tree/7b1692ab145c3c4996977db5d169dedc411a4648) includes its matching frontend and instructions.

## 1. Start the entire app (no API key needed)

Install **Node.js 24 LTS (recommended), or Node.js 22.13+** from [nodejs.org](https://nodejs.org/). npm comes with it. Check your installation with `node --version` and `npm --version`.

Open a terminal **in the project root**, the folder containing `package.json`, `frontend/`, and `backend/`:

```sh
npm install
npm run dev
```

Open **http://localhost:3000**. Keep the terminal open; press Ctrl+C to stop the app. Open the server address, not `frontend/index.html` directly or a separate Live Server address.

Without a key, the yellow banner says **Demo mode**. All three modes work using deterministic, context-sensitive samples. They adapt to topics, settings, preferences, some follow-ups, and stated boundaries. They are not AI-generated and cannot understand arbitrary requests as well as a model.

## 2. Add your OpenAI API key

1. Create a key in your [OpenAI API project](https://platform.openai.com/api-keys). Ensure the project has model access and available API credits/billing. API usage is billed separately from ChatGPT.
2. Copy `backend/.env.example` to **`backend/.env`**. If that file already exists, edit it instead of overwriting it.

   macOS/Linux:

   ```sh
   cp backend/.env.example backend/.env
   ```

   Windows PowerShell:

   ```powershell
   Copy-Item backend/.env.example backend/.env
   ```

3. Open `backend/.env` in your editor and put the real key after `OPENAI_API_KEY=`:

   ```dotenv
   OPENAI_API_KEY=replace_this_with_your_real_key
   OPENAI_MODEL=gpt-6.1-terra
   PORT=3000
   RATE_LIMIT_MAX=30
   TRUST_PROXY_HOPS=0
   ```

4. Stop and restart `npm run dev`. The banner will say **AI mode**. Send a message to verify that your key works. The health endpoint checks configuration, not OpenAI credentials.

Never put the key in `frontend/`, paste it into a chat, or commit it. `.gitignore` excludes `.env` files; only the blank example is tracked. Hosted environment variables also work and take precedence over the file. Leave `OPENAI_API_KEY` empty to return to demo mode.

The official `openai` Node SDK calls the Responses API with structured JSON outputs. The default [GPT-6.1 Terra](https://developers.openai.com/api/docs/models/gpt-6.1-terra) is documented for fast responses and natural writing. You can change `OPENAI_MODEL` to an available Responses model that supports structured outputs and `reasoning.effort: none`. Access depends on your account. See the [OpenAI quickstart](https://developers.openai.com/api/docs/quickstart).

A configured but invalid key produces a helpful error. Failed AI calls do **not** silently switch to demo responses.

## 3. Try the complete flow

1. Enter “Maya”, “anime and drawing”, and “we sit together at lunch”.
2. Optionally enter “new classmate”, “shy”, and a gentle tone.
3. Click **Get 3 starters**. You should see exactly three cards and a follow-up tip.
4. **Copy** copies one opener. **Practice** puts it into the chat box; press Send to rehearse.
5. Send another message. The next request includes previous exchanges in that mode.
6. Switch to **Coach**, enter a draft, and ask a follow-up question after its feedback.
7. Refresh: completed chats and context remain in the current tab. **Start over** clears the selected mode. **Clear all session data** clears all modes and context.

The encouragement banner is a practice milestone, not an assessment of someone else's feelings. This app never sends messages to another person.

## 4. Commands and testing

```sh
npm run dev   # Whole app, with backend JS watching
npm start     # Whole app, without a file watcher
npm run check
npm test
```

Tests use Node's test runner, Supertest, and jsdom. They cover Express routes, the frontend-to-backend demo flow, cards/copying, session restore, validation, rate limits, provider failures, duplicate submissions, retry behavior, mode switching, and reset races.

OpenAI tests exercise the official SDK with intercepted HTTP responses. **They need no key, make no paid calls, and do not prove that a real key/model is available.** Tests open temporary local ports, so localhost networking must be permitted. The same commands can be used in your team's CI setup.

## API contract

### GET /api/health

Returns `{"status":"ok","demo":true,"provider":"demo"}` without a key, or `demo:false` and `provider:"openai"` with a configured key. This checks server readiness/configuration, not AI connectivity.

### POST /api/chat

Send `Content-Type: application/json`:

```json
{
  "mode": "practice",
  "context": {
    "person": "Maya",
    "common": "drawing",
    "situation": "lunch",
    "relationship": "new classmate",
    "personality": "shy",
    "tone": "gentle"
  },
  "history": [
    {"role": "user", "content": "Hey!"},
    {"role": "assistant", "content": "Hi! How is your day?"}
  ],
  "message": "What are you drawing?"
}
```

`mode` is `starters`, `practice`, or `coach`. All context fields are optional strings. Practice and Coach require a nonempty message. History includes previous messages only: the current message is separate. Only `user` and `assistant` history roles are accepted.

Success: `{"reply":"...","advice":"...","demo":true}`. Starters additionally returns `"starters":["...","...","..."]`; its `reply` contains the same openers as a numbered list for compatibility with the original frontend.

### POST /api/starters

Uses the same request shape; `mode` can be omitted and is always treated as `starters`. Supply some context or a message. Returns exactly three starters, follow-up advice, and the demo flag.

Errors return `{"error":"Helpful explanation","code":"STABLE_CODE"}` with status 400 (validation), 413 (too large), 415 (content type), 422 (refusal), 429 (rate/usage limit), 502 (provider/format), 503 (credentials/access), or 504 (timeout). Raw provider errors and credentials are never returned.

## Privacy, limits, and deployment

- No database, server conversation files, or request-body logging. Each request carries its recent history.
- Context and completed chats use **sessionStorage**, scoped to the current browser tab. They survive refresh; closing the tab normally ends the session, though browser session-restore features may restore it. Use **Clear all session data** to explicitly remove it. Storage is not encrypted; avoid sensitive details on shared devices. Old `cc-*` values are removed from localStorage.
- Each mode has its own history; context is shared. The latest 20 messages, up to 24,000 history characters, are retained/sent. Older turns eventually drop out.
- In AI mode, messages/context go to OpenAI with `store:false`. This is not a guarantee of zero provider retention; see [OpenAI data controls](https://developers.openai.com/api/docs/guides/your-data).
- Messages are limited to 2,000 characters; history entries to 4,000; total request bodies to 96 KB. Context fields have explicit limits in the form and validation schema.
- Both AI endpoints share **30 requests per minute per IP** by default. Devices on a school network may share an IP. Configure `RATE_LIMIT_MAX` if needed. The limiter keeps temporary counters in memory and resets on restart; use a shared limiter store before running multiple instances.
- OpenAI calls time out after 22 seconds, with automatic SDK retries disabled. Browser requests time out after 30 seconds. Reset aborts the browser request and signals upstream cancellation; already-started provider work may still incur usage.
- Only `index.html`, `style.css`, and `script.js` are public assets. Backend files and secrets are not served.
- Deploy one Node service with `npm ci` for installation and `npm start` to start. Set the key in the host's secret settings and use HTTPS. No build command or database is needed.
- Keep `TRUST_PROXY_HOPS=0` locally. Behind a proxy, use only the known number of trusted hops in your hosting topology; trusting arbitrary forwarded IP headers can bypass rate limits.

## Troubleshooting

| Problem | What to do |
| --- | --- |
| Still in demo mode | Check that the file is `backend/.env`, the key is not blank, and restart. |
| AI key/access error | Check key validity, project permissions, and model access. Never paste the key into a bug report. |
| AI busy/credits error | Wait or check API billing and usage limits. |
| Port 3000 busy | Set `PORT=3001` in `backend/.env`, restart, and open `http://localhost:3001`. |
| Chat unavailable | Open the address printed by `npm run dev`, not a file URL or another frontend server. |
| Clipboard blocked | Use localhost/HTTPS, or select and copy the opener manually. |

## Code map

```text
backend/
  app.js          Routes, rate limiting, headers, static files, errors
  server.js       Starts the server
  config.js       Reads backend/.env and validates configuration
  validation.js   Request and AI-output schemas
  ai.js           Official OpenAI SDK and demo selection
  prompts.js      Teen-appropriate rules and mode instructions
  demo.js         Context-sensitive sample responses
  errors.js       Safe public errors
frontend/         Interface, styles, session state, API requests
test/             API, SDK-adapter, and frontend integration tests
```
