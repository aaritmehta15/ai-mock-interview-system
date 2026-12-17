// Web Speech recognition is still vendor-prefixed in some browsers.
interface Recognition {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onresult: (event: { results: SpeechRecognitionResultList }) => void;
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

export function createVoiceInput(Recognizer: RecognitionConstructor | undefined, options: InputOptions) {
  let active: Recognition | undefined;
  let listening = false;
  let previous = '';
  let transcript = '';
  let answerTimer: ReturnType<typeof setTimeout> | undefined;
  let restartTimer: ReturnType<typeof setTimeout> | undefined;

  function stop() {
    listening = false;
    clearTimeout(answerTimer);
    clearTimeout(restartTimer);
    // Invalidate callbacks before abort, including synchronous onend notifications.
    const rec = active;
    active = undefined;
    rec?.abort();
  }

  function reset() {
    stop();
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
    if (!words || /^(um+|uh+|hmm+|ok(ay)?|yeah|yes|sure|hello|hi|thanks|thank you|let me think|one second|give me a moment)$/.test(words)) return;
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

  function listen() {
    if (active) return;
    if (!Recognizer) {
      fail('Voice input is unavailable in this browser. Type your answer or try Chrome or Edge.');
      return;
    }

    listening = true;
    previous = transcript;
    try {
      const rec = new Recognizer();
      active = rec;
      rec.continuous = true;
      rec.interimResults = true;
      rec.lang = 'en-IN';
      rec.onspeechstart = () => {
        if (active === rec) clearTimeout(answerTimer);
      };
      rec.onresult = ({ results }) => {
        if (active !== rec) return;
        // The list includes earlier final segments and revisions to interim words.
        const parts = Array.from(results, item => item[0]?.transcript.trim());
        transcript = [previous, ...parts].filter(Boolean).join(' ');
        options.onTranscript(transcript);
        scheduleAnswer(Boolean(results[results.length - 1]?.isFinal));
      };
      rec.onerror = ({ error }) => {
        if (active !== rec || error === 'no-speech' || error === 'aborted') return;
        fail(error === 'not-allowed' || error === 'service-not-allowed'
          ? 'Microphone permission denied. Allow microphone access and unmute, or type your answer.'
          : 'Voice input stopped. Check your microphone and connection, then unmute or type your answer.');
      };
      rec.onend = () => {
        if (active !== rec) return;
        active = undefined;
        // Browsers can end recognition during a pause. Preserve the pending answer.
        restartTimer = setTimeout(listen, 200);
      };
      rec.start();
    } catch {
      fail('Could not start the microphone. Unmute to retry or type your answer.');
    }
  }

  return { listen, stop, reset, getText: () => transcript };
}
