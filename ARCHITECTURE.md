# Architecture

The browser manages speech recognition and playback. FastAPI manages interview progression, generates replies and speech audio, and stores the transcript in SQLite.

```mermaid
flowchart LR
  A[Microphone] --> B[Browser speech recognition]
  B --> C[FastAPI interview chat]
  C --> D[(SQLite transcript and question plan)]
  C --> E[Edge speech synthesis]
  E --> F[Browser audio playback]
  D --> G[Interview feedback]
```

## Listening and interruption

[voiceInput.ts](frontend/src/lib/voiceInput.ts) collects interim and final Web Speech results. A pause submits the recognized answer, with extra time allowed for provisional results and unfinished phrases. The microphone can keep listening through the interviewer's reply. When recognized words differ from the spoken prompt, the browser can cancel playback and keep the candidate's opening words. Space and the Interrupt button also cancel playback.

Echo filtering compares text with the current prompt. Interruption timing and accuracy vary with recognition latency, background noise and speaker echo. A watchdog restarts stalled recognition, and the app retries transient errors. The user can type when voice input is unavailable.

[voicePlayback.ts](frontend/src/lib/voicePlayback.ts) fetches persona-specific MP3 audio and plays it with Web Audio. It cancels pending requests and playback on interruption and can fall back to browser speech synthesis.

## Interview state and evaluation

[chat_service.py](backend/services/chat_service.py) uses the interviewer's recorded question index to track progress. The introduction is index zero. A brief proposal can prompt one follow-up. Partial reasoning, code, or a request to move on can advance the interview. Repeat and clarification requests normally stay on the same question. Repeated hint requests can move the session forward.

Each attempt has its own session ID. It can reuse the question plan from intake without reusing the prior transcript. [evaluation_service.py](backend/services/evaluation_service.py) uses recorded question indices to associate answers with prompts and mark unreached questions. The report can include transcript evidence and estimated speech pace and filler counts.

## Hosting

Vercel serves the Vite app and Render hosts FastAPI. SQLite data lives on the backend filesystem, so history durability depends on the storage configured for that deployment. [agent.py](backend/agent.py) implements a separate LiveKit voice worker. Browser interviews on the public site use the FastAPI chat and speech endpoints.
