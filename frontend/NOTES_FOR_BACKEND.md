# Notes for the backend partner

The frontend was redesigned. **The API contract is unchanged**, and nothing in `backend/` was edited.

## What the frontend sends

`POST /api/chat`

```json
{
  "mode": "starters" | "practice" | "coach",
  "context": { "person": "Maya", "common": "anime and drawing", "situation": "we sit together at lunch" },
  "history": [
    { "role": "user", "content": "Hey Maya!" },
    { "role": "assistant", "content": "Oh hi!" }
  ],
  "message": "What are you drawing?"
}
```

It expects `{ "reply": "..." }` on success or `{ "error": "..." }` on failure.

## Things to check on your side

1. **History format.** Each mode keeps its own history as `{role, content}` with role `"user"` or `"assistant"`. If `app.py` expects a different shape (for example `"bot"` instead of `"assistant"`), tell me and I'll change the frontend. You won't need to change anything.
2. **Starters reply format.** The frontend splits the reply into 3 cards. It works best when the reply is a numbered list:
   ```
   1. First opener
   2. Second opener
   3. Third opener
   ```
   It also handles `-` and `•` bullets, or one opener per line. Asking the model for a numbered list with no extra commentary gives the cleanest cards.
3. **Starters with no typed message.** In Starters mode the user can just click "Get 3 starters" without typing anything. The frontend then sends `message: "Give me 3 conversation starters."`.
4. **Error messages.** The frontend never shows the raw error text to users. It looks for keywords in the `error` string and shows a friendly message instead:
   - `rate` / `429` → "Lots of people are chatting, wait a few seconds"
   - `key` / `auth` → "The AI isn't set up correctly yet (API key problem)"
   - `mode` → "That mode isn't available right now"
   - anything else → a generic "try again" message
5. **Timeout.** The frontend gives up after 30 seconds and offers a "Try again" button.
6. **Static files.** The page loads `style.css` and `script.js` with relative paths from `index.html`, and calls `/api/chat` on the same server. If Flask serves `frontend/` at `/`, no changes are needed.
