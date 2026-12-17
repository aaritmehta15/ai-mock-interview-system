# AI Mock Interviewer

Practice technical interviews by voice. Choose a role, experience level and interviewer. You can add a resume or project for personalized questions, then review the transcript and feedback.

[Live app](https://ai-mock-interview-system-liart.vercel.app) · [API reference](https://ai-mock-interview-backend-v832.onrender.com/docs)

## Using the app

1. Start as a guest or sign in with Google.
2. Set your interview goal and choose an interviewer.
3. Allow microphone access in Chrome or Edge. The interviewer greets you first. Speak and pause to send your answer, or type it.
4. Speak over the interviewer to interrupt. Space or the Interrupt button also works. Try “Could you repeat that?”, “Next question”, or “I don't know”.
5. Select **End & Evaluate** to review your feedback and transcript.

The interviewer can ask one follow-up when a brief proposal needs more detail. A partial explanation can be enough to move on. Spoken interruptions depend on browser recognition and speaker echo.

## Run locally

Use Python 3.11 or newer and Node.js 24. Start the backend from the repository root.

```sh
cd backend
python -m venv venv
# Activate venv using your shell, then copy .env.example to .env
python -m pip install -r requirements.txt
python run_server.py
```

Set `GROQ_API_KEY` in `backend/.env` to enable model-generated responses. The browser interview uses local fallback responses when the model is unavailable.

In another terminal, start the frontend.

```sh
cd frontend
npm ci
npm run dev
```

Open the local URL printed by Vite. The frontend defaults to `http://localhost:8000` for the API.

## Deployment and development

The production frontend runs on Vercel and the API runs on Render. The browser interview uses Web Speech, FastAPI and Edge neural text-to-speech. The repository includes a separate LiveKit worker for LiveKit sessions.

- [Architecture](ARCHITECTURE.md)
- [Frontend setup and checks](frontend/README.md)
- [Backend setup and API](backend/README.md)
- [Contributing](CONTRIBUTING.md)

## 🛡️ License & Attribution

This project is licensed under the **MIT License** — see [`LICENSE`](LICENSE) for complete details.

### ⚖️ Attribution & Citation Policy
Under the terms of the **MIT License**, preserving the original copyright notice (`Copyright (c) 2026 Aarit Mehta`) in all copies and substantial portions is a **strict legal requirement**.

If you fork, adapt, reference, or build upon this codebase, its architecture, or its concepts (including the *Append-Only SQLite Turn Ledger*, the *Anti-Phantom Evaluation Protocol*, the *Dynamic Blueprint Engine*, or the *browser voice pipeline*):
1. **Mandatory Credit**: You **MUST** provide prominent, clear credit to **Aarit Mehta** as the original creator.
2. **Repository Backlink**: You **MUST** include a direct, visible link back to this original repository:  
   `https://github.com/aaritmehta15/ai-mock-interview-system`
3. **Academic & Portfolio Integrity**: You may **NOT** claim this architecture or project as your own original work in academic evaluations, hackathons, portfolio submissions, or commercial products without explicit attribution.

```bibtex
@software{mehta2026apexinterview,
  author = {Mehta, Aarit},
  title = {Apex Interview AI: Voice Mock Interviewer},
  url = {https://github.com/aaritmehta15/ai-mock-interview-system},
  year = {2026}
}
```

---

## 👨‍💻 Author & Creator

**Aarit Mehta**  
*Final-Year B.Tech in Artificial Intelligence & Data Science (Graduating 2027)*  
- **GitHub**: [@aaritmehta15](https://github.com/aaritmehta15)  
- **Repository**: [ai-mock-interview-system](https://github.com/aaritmehta15/ai-mock-interview-system)

