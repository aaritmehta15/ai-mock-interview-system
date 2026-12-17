# Backend

FastAPI provides interview setup, question progression, speech synthesis, transcripts, feedback and history.

## Local development

From this directory, create and activate a Python virtual environment, copy `.env.example` to `.env`, and run the following.

```sh
python -m pip install -r requirements.txt
python run_server.py
```

Set `GROQ_API_KEY` to enable model-generated responses and optionally set `GROQ_MODEL`. SQLite stores question plans and turns. Set `LEDGER_DB_PATH` to choose the database file.

## Browser interview endpoints

| Endpoint | Purpose |
| --- | --- |
| `POST /api/blueprint` | Generate a question plan for the target role |
| `POST /api/interview/start` | Return the greeting and initialize an attempt. An optional `blueprint_session_id` identifies an existing plan |
| `POST /api/interview/chat` | Accept a transcript or typed answer with optional code and return the reply, active question and completion state |
| `GET /api/tts` | Synthesize persona-specific MP3 audio from reply text |
| `GET /api/ledger/{session_id}` | Read recorded interview turns |
| `POST /api/evaluate/{session_id}` | Generate feedback for the session |
| `GET /health` | Check service health |

Open `/docs` for schemas and the full API reference.

The chat service holds the current question during a follow-up, repeat or clarification. It can advance after partial reasoning and accepts requests to skip a question. Evaluation uses question indices to group answers and exclude unreached questions from scoring.

Render runs the HTTP API with `python run_server.py`. The separate LiveKit worker in `agent.py` requires LiveKit and Gemini credentials when used. See [Architecture](../ARCHITECTURE.md) for the browser voice flow.

## Tests

With the backend environment activated, run from the repository root.

```sh
python -m unittest discover -s backend/tests -v
```
