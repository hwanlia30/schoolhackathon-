# Frontend/backend handoff

The backend is now Node.js + Express. Start the whole app from the root with `npm install` and `npm run dev`. See [README.md](../README.md) for setup, API examples, privacy, and tests.

- `GET /api/health` reports readiness and demo mode.
- `POST /api/starters` returns exactly three `starters`, a numbered-list `reply`, follow-up `advice`, and `demo`.
- `POST /api/chat` handles `starters`, `practice`, and `coach`, preserving the original `reply` contract.
- Requests carry `{ mode, context, history, message }`. Context supports `person`, `common`, `situation`, `relationship`, `personality`, and `tone`.
- History uses `user` and `assistant`. The current message is separate and is appended exactly once.
- The frontend prefers the structured `starters` array so prose does not become extra cards.
- Errors include a safe `error` and stable `code` for friendly frontend messages.
- The server's OpenAI timeout is 22 seconds; the browser's is 30 seconds. Retry does not duplicate the user message.
- Context and completed chats stay in the current browser-tab session. Each mode has its own recent history; context is shared. The backend stores no conversations.
- Reset cancels the selected mode's pending request and ignores late replies. Clear all session data clears every mode and context field.
- Express serves frontend and API from the same origin. No separate frontend server or CORS package is needed.
- Put the key only in `backend/.env` or hosting secrets. Without a key, context-sensitive samples are explicitly labeled demo mode.
