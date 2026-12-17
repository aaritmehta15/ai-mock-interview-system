function selectVoice(voices: SpeechSynthesisVoice[], persona: string) {
  const english = voices.filter(v => v.lang.startsWith('en'));
  const name = persona === 'priya' ? /neerja|zira|samantha|female|karen|victoria|sonia/i
    : persona === 'marcus' ? /ryan|george|daniel|david|\bmale\b/i
    : /guy|david|mark|daniel|natural|google/i;
  return english.find(v => name.test(v.name)) ?? english[0] ?? null;
}

export function playVoice(
  context: AudioContext | null,
  url: string,
  text: string,
  persona: string,
  onDone: (played: boolean) => void,
) {
  let stopped = false;
  let source: AudioBufferSourceNode | undefined;
  let utterance: SpeechSynthesisUtterance | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const request = new AbortController();

  function cancel() {
    if (stopped) return;
    stopped = true;
    clearTimeout(timer);
    request.abort();
    if (source) {
      source.onended = null;
      source.stop();
      source.disconnect();
    }
    if (utterance) window.speechSynthesis.cancel();
  }

  function finish(played: boolean) {
    if (stopped) return;
    cancel();
    onDone(played);
  }

  function browserSpeech() {
    if (stopped) return;
    if (!window.speechSynthesis) return finish(false);
    try {
      utterance = new SpeechSynthesisUtterance(text);
      utterance.lang = 'en-US';
      utterance.voice = selectVoice(window.speechSynthesis.getVoices(), persona);
      utterance.onend = () => finish(true);
      utterance.onerror = () => finish(false);
      timer = setTimeout(() => finish(false), 5000 + text.split(/\s+/).length * 900);
      window.speechSynthesis.speak(utterance);
      if (window.speechSynthesis.paused) window.speechSynthesis.resume();
    } catch {
      finish(false);
    }
  }

  async function play() {
    if (!context || context.state !== 'running') return browserSpeech();
    timer = setTimeout(() => request.abort(), 4500);
    try {
      const response = await fetch(url, { signal: request.signal });
      if (!response.ok) throw new Error('Speech service unavailable');
      const audio = await context.decodeAudioData(await response.arrayBuffer());
      if (stopped) return;
      clearTimeout(timer);
      source = context.createBufferSource();
      source.buffer = audio;
      source.connect(context.destination);
      source.onended = () => finish(true);
      source.start();
      timer = setTimeout(() => finish(false), audio.duration * 1000 + 2000);
    } catch {
      clearTimeout(timer);
      browserSpeech();
    }
  }

  // StrictMode can immediately clean up and re-run a mount effect.
  queueMicrotask(() => { if (!stopped) void play(); });
  return cancel;
}
