// Web Speech recognition is still vendor-prefixed in some browsers.
interface Recognition {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onresult: (event: { results: SpeechRecognitionResultList }) => void;
  onstart: () => void;
  onspeechstart: () => void;
  onend: () => void;
  onerror: (event: { error: string }) => void;
  start(): void;
  abort(): void;
}

type RecognitionConstructor = new () => Recognition;

interface InputOptions {
  pauseSeconds: number;
  onTranscript: (text: string) => void;
  onInterrupt: () => void;
  onAnswer: (text: string) => void;
  onUnavailable: (message: string) => void;
}

export function browserRecognition() {
  const browser = window as Window & {
    SpeechRecognition?: RecognitionConstructor;
    webkitSpeechRecognition?: RecognitionConstructor;
  };
  return browser.SpeechRecognition ?? browser.webkitSpeechRecognition;
}

// Strip loudspeaker audio even when it shares a recognition segment with the answer.
function candidateWords(text: string, prompt: string) {
  const parts = text.split(/\s+/);
  const normalize = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '');
  const words = parts.map(normalize);
  const spoken = prompt.split(/\s+/).map(normalize);
  let prefix = 0;
  for (let start = 0; start < spoken.length; start++) {
    if (spoken[start] !== words[0]) continue;
    let matches = 0;
    for (let i = 0; i < words.length && start + i < spoken.length; i++) {
      if (spoken[start + i] !== words[i]) continue;
      matches++;
      if (matches / (i + 1) >= 0.7) prefix = Math.max(prefix, i + 1);
    }
  }
  if (prefix === words.length) return '';
  return parts.slice(prefix >= 2 ? prefix : 0).join(' ');
}

export function createVoiceInput(Recognizer: RecognitionConstructor | undefined, options: InputOptions) {
  let active: Recognition | undefined;
  let listening = false;
  let playing = false;
  let prompt = '';
  let echoUntil = 0;
  let failures = 0;
  let watchdog: ReturnType<typeof setTimeout> | undefined;
  let previous = '';
  let transcript = '';
  let answerTimer: ReturnType<typeof setTimeout> | undefined;
  let restartTimer: ReturnType<typeof setTimeout> | undefined;

  function stop() {
    listening = false;
    failures = 0;
    clearTimeout(answerTimer);
    clearTimeout(restartTimer);
    clearTimeout(watchdog);
    // Invalidate callbacks before abort, including synchronous onend notifications.
    const rec = active;
    active = undefined;
    if (rec) {
      try { rec.abort(); } catch { /* Already closed by the browser. */ }
    }
  }

  function reset() {
    stop();
    prompt = '';
    playing = false;
    previous = transcript = '';
    options.onTranscript('');
  }

  function fail(message: string) {
    stop();
    options.onUnavailable(message);
  }

  function scheduleAnswer(final: boolean) {
    clearTimeout(answerTimer);
    const words = transcript.toLowerCase().replace(/[.,?!]+$/g, '').trim();
    if (!words || /^(wait|stop|pause|sorry|hold on|um+|uh+|hmm+|ok(ay)?|yeah|yes|sure|hello|hi|thanks|thank you|let me think|one second|give me a moment)$/.test(words)) return;
    // Allow a longer thinking pause after unfinished clauses or provisional recognition.
    const unfinished = !/[.?!]$/.test(transcript) && /\b(and|or|but|because|so|then|if|the|a|to|with|for|that|is|um+|uh+)$/.test(words);
    const pause = Math.min(2.3, Math.max(1.5, options.pauseSeconds / 2));
    const delay = final && !unfinished ? pause : Math.max(3.5, options.pauseSeconds);
    answerTimer = setTimeout(() => {
      if (!listening) return;
      stop();
      options.onAnswer(transcript);
    }, delay * 1000);
  }

  function playback(text: string) {
    if (text) {
      clearTimeout(answerTimer);
      prompt = text;
      playing = true;
    } else if (playing) {
      playing = false;
      echoUntil = Date.now() + 1200;
      // Recover quickly when the browser silently stalled during a long prompt.
      if (active) {
        clearTimeout(watchdog);
        watchdog = setTimeout(() => retry(), 6500);
      }
    }
  }

  function retry(transient = false) {
    if (!listening) return;
    clearTimeout(watchdog);
    clearTimeout(restartTimer);
    const rec = active;
    active = undefined;
    if (rec) {
      try { rec.abort(); } catch { /* Already closed by the browser. */ }
    }
    if (transient && ++failures > 3) {
      fail('Voice input stopped. Check your microphone and connection, then unmute or type your answer.');
      return;
    }
    restartTimer = setTimeout(listen, transient ? 350 * failures : 200);
  }

  function listen() {
    if (active) return;
    if (!Recognizer) {
      fail('Voice input is unavailable in this browser. Type your answer or try Chrome or Edge.');
      return;
    }

    listening = true;
    previous = transcript;
    let filter = playing || Date.now() < echoUntil ? prompt : '';
    let heardEcho = false;
    function checkActivity() {
      clearTimeout(watchdog);
      watchdog = setTimeout(() => retry(), 18000);
    }
    try {
      const rec = new Recognizer();
      active = rec;
      rec.continuous = true;
      rec.interimResults = true;
      rec.lang = 'en-IN';
      rec.onstart = () => {
        if (active === rec) checkActivity();
      };
      rec.onspeechstart = () => {
        if (active !== rec) return;
        checkActivity();
        if (answerTimer && transcript && !playing) scheduleAnswer(false);
      };
      rec.onresult = ({ results }) => {
        if (active !== rec) return;
        // The list includes earlier final segments and revisions to interim words.
        const parts = Array.from(results, item => item[0]?.transcript.trim());
        checkActivity();
        failures = 0;
        const raw = parts.filter(Boolean).join(' ');
        if (!raw) return;
        if (!playing && !heardEcho && Date.now() >= echoUntil) filter = '';
        const words = filter ? candidateWords(raw, filter) : raw;
        if (words !== raw) heardEcho = true;
        if (!words) return;
        if (playing) {
          if (!/^(stop|wait|pause|sorry)\b/i.test(words) && words.split(/\s+/).length < 2 &&
              !results[results.length - 1]?.isFinal) return;
          playing = false;
          options.onInterrupt();
        }
        transcript = [previous, words].filter(Boolean).join(' ');
        options.onTranscript(transcript);
        scheduleAnswer(Boolean(results[results.length - 1]?.isFinal));
      };
      rec.onerror = ({ error }) => {
        if (active !== rec) return;
        if (error === 'not-allowed' || error === 'service-not-allowed') {
          fail('Microphone permission denied. Allow microphone access and unmute, or type your answer.');
        } else {
          retry(error !== 'no-speech');
        }
      };
      rec.onend = () => {
        if (active === rec) retry();
      };
      watchdog = setTimeout(() => retry(true), 6000);
      rec.start();
    } catch {
      retry(true);
    }
  }

  return { playback, listen, stop, reset, getText: () => transcript };
}
