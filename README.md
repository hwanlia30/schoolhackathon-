# Convo Coach 💬

An AI chatbot that helps shy students take the first step in starting a conversation.

- **Starters**: 3 conversation openers based on what two people have in common
- **Practice**: the AI role-plays the other person so you can rehearse
- **Coach**: feedback on a message before you send it

## Run it

```bash
cd backend
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
python app.py
```

Then open http://localhost:5050. (Port 5000 is used by AirPlay on Macs. Use `PORT=xxxx python app.py` to change the port.)

Without an API key it runs in **mock mode** with canned replies, which is fine for frontend work and backup demos.

To use the real AI, get a key from https://console.anthropic.com and run:

```bash
export ANTHROPIC_API_KEY=your-key-here
python app.py
```

Never commit your key to GitHub.

## Project layout

```
frontend/   index.html, style.css, script.js   (UI, plain HTML/CSS/JS)
backend/    app.py (Flask), requirements.txt   (API + serves the frontend)
```

## API

`POST /api/chat`

```json
{ "mode": "starters | practice | coach",
  "context": { "person": "", "common": "", "situation": "" },
  "history": [ { "role": "user | assistant", "content": "" } ],
  "message": "" }
```

Returns `{ "reply": "..." }` or `{ "error": "..." }`.
