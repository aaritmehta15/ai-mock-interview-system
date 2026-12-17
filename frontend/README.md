# Frontend

The React and TypeScript app covers interview setup, voice practice, transcripts, reports and history.

## Local development

From this directory, run these commands with Node.js 24.

```sh
npm ci
npm run dev
```

The API defaults to `http://localhost:8000`. Set `VITE_API_URL` or `VITE_API_BASE` for a different backend. See [.env.example](.env.example) for Google sign-in configuration. The app also supports guest access.

## Voice interview

[Interview.tsx](src/pages/Interview.tsx) starts each attempt and prepares the browser audio context. [LiveKitRoomWrapper.tsx](src/components/LiveKitRoomWrapper.tsx) renders the production interview screen and coordinates microphone input, playback, typed input and the transcript. The browser voice flow uses [voiceInput.ts](src/lib/voiceInput.ts) and [voicePlayback.ts](src/lib/voicePlayback.ts).

Allow microphone access in Chrome or Edge. Pause to send an answer automatically, speak over the interviewer to interrupt, or use Space or the Interrupt button. Voice behavior varies by browser and audio setup. The screen shows microphone state and transcript text. Reports include speech estimates when available.

## Checks and deployment

```sh
node --test voice.test.mjs
npm run lint
npm run build
```

Vercel builds the frontend and serves client-side routes through the SPA rewrite. Set the production API URL in Vercel's build environment.
