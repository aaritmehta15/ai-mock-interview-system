import test from 'node:test';
import assert from 'node:assert/strict';
import { createVoiceInput } from './src/lib/voiceInput.ts';
import { playVoice } from './src/lib/voicePlayback.ts';

function setup(t, prompt = '') {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const sessions = [];
  const answers = [];
  const errors = [];
  const interruptions = [];
  class Recognition {
    start() { sessions.push(this); this.onstart(); }
    abort() { this.onend(); }
    say(...segments) {
      this.onresult({ results: segments.map(([transcript, isFinal = true]) => ({
        0: { transcript }, isFinal,
      })) });
    }
  }
  const mic = createVoiceInput(Recognition, {
    pauseSeconds: 4,
    onTranscript() {},
    onInterrupt: () => interruptions.push(true),
    onAnswer: text => answers.push(text),
    onUnavailable: message => errors.push(message),
  });
  mic.playback(prompt);
  mic.listen();
  return { mic, sessions, answers, errors, interruptions, tick: ms => t.mock.timers.tick(ms) };
}

test('combines revised words and waits for the candidate to finish', t => {
  const { sessions: [rec], answers, tick } = setup(t);
  rec.say(['I would use cash', false]);
  tick(2500);
  rec.say(['I would use a cache because']);
  tick(2800);
  rec.say(['I would use a cache because'], ['reads are frequent']);
  tick(1900);
  rec.onspeechstart();
  tick(300);
  assert.deepEqual(answers, []);
  rec.say(['I would use a cache because'], ['reads are frequent'], ['and writes are rare']);
  tick(2000);
  rec.say(['late words']);
  tick(5000);
  assert.deepEqual(answers, ['I would use a cache because reads are frequent and writes are rare']);
});

test('preserves speech across browser restarts and clears it for the next question', t => {
  const { mic, sessions, answers, tick } = setup(t);
  sessions[0].say(['I built a search engine']);
  sessions[0].onend();
  tick(200);
  sessions[1].say(['in Python']);
  tick(2100);
  mic.reset();
  mic.listen();
  sessions[2].say(['Could you repeat that?']);
  tick(2100);
  assert.deepEqual(answers, ['I built a search engine in Python', 'Could you repeat that?']);
});

test('silence, fillers, mute and stale recognition callbacks cannot submit', t => {
  const { mic, sessions: [rec], answers, tick } = setup(t);
  tick(6000);
  rec.say(['Um']);
  tick(6000);
  rec.say(['unfinished']);
  mic.stop();
  rec.say(['late result']);
  tick(6000);
  assert.deepEqual(answers, []);
  assert.equal(mic.getText(), 'unfinished');
});

test('permission denial stops recognition without an endless retry loop', t => {
  const { sessions, errors, tick } = setup(t);
  sessions[0].onerror({ error: 'not-allowed' });
  tick(5000);
  assert.equal(sessions.length, 1);
  assert.match(errors[0], /permission denied/);
});

test('interrupt during audio fetch prevents late playback and completion', async t => {
  let done = false;
  let started = false;
  const pending = Promise.withResolvers();
  const fetch = t.mock.method(globalThis, 'fetch', () => pending.promise);
  const cancel = playVoice({
    state: 'running',
    decodeAudioData: async () => ({}),
    createBufferSource() { started = true; },
  }, '/tts', 'Question', 'alex', () => { done = true; });
  await Promise.resolve();
  cancel();
  assert.ok(fetch.mock.calls[0].arguments[1].signal.aborted);
  pending.resolve({ ok: true, arrayBuffer: async () => new ArrayBuffer(1) });
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(started, false);
  assert.equal(done, false);
});

test('playback completes once and cancels the safety timeout', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  t.mock.method(globalThis, 'fetch', async () => ({ ok: true, arrayBuffer: async () => new ArrayBuffer(16) }));
  const results = [];
  const source = { connect() {}, start() {}, stop() {}, disconnect() {} };
  playVoice({
    state: 'running',
    decodeAudioData: async () => ({ duration: 1 }),
    createBufferSource: () => source,
  }, '/tts', 'Hello', 'alex', success => results.push(success));
  await new Promise(resolve => setImmediate(resolve));
  source.onended();
  t.mock.timers.tick(6000);
  assert.deepEqual(results, [true]);
});

test('uses browser speech when neural audio cannot load and ignores late cancellation events', async t => {
  t.mock.method(globalThis, 'fetch', async () => ({ ok: false }));
  const results = [];
  let speech;
  globalThis.window = {
    speechSynthesis: {
      getVoices: () => [{ name: 'Daniel', lang: 'en-GB' }, { name: 'Neerja', lang: 'en-IN' }],
      speak: utterance => { speech = utterance; },
      cancel: () => speech.onerror(),
    },
  };
  globalThis.SpeechSynthesisUtterance = class {};
  t.after(() => {
    delete globalThis.window;
    delete globalThis.SpeechSynthesisUtterance;
  });
  const cancel = playVoice({ state: 'running' }, '/tts', 'Question', 'priya', ok => results.push(ok));
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(speech.voice.name, 'Neerja');
  cancel();
  speech.onend();
  assert.deepEqual(results, []);
});

test('spoken barge-in stops audio once, strips echo and keeps the opening words', t => {
  const { mic, sessions, interruptions, answers, tick } = setup(t, 'How would you handle retries?');
  const rec = sessions[0];
  rec.say(['how would you', false]);
  assert.equal(interruptions.length, 0);
  rec.say(['how would you'], ['I would', false]);
  assert.equal(interruptions.length, 1);
  mic.playback('');
  mic.listen();
  rec.say(['how would you'], ['I would use a unique key']);
  tick(2400);
  assert.deepEqual(answers, ['I would use a unique key']);
  assert.equal(sessions.length, 1);
  assert.equal(interruptions.length, 1);
});

test('delayed echo after natural completion is ignored and the next answer is captured', t => {
  const { mic, sessions, interruptions, answers, tick } = setup(t, 'How would you handle retries?');
  mic.playback('');
  sessions[0].say(['handle retries']);
  tick(4000);
  assert.deepEqual(answers, []);
  sessions[0].say(['handle retries'], ['I prefer backoff']);
  tick(2200);
  assert.deepEqual(answers, ['I prefer backoff']);
  assert.deepEqual(interruptions, []);
});

test('automatically recovers from stalled recognition and transient errors', t => {
  const { sessions, answers, tick } = setup(t);
  tick(18000);
  tick(250);
  sessions[1].onerror({ error: 'network' });
  tick(400);
  sessions[2].say(['I can continue now']);
  tick(2100);
  assert.deepEqual(answers, ['I can continue now']);
});

test('saying wait interrupts immediately without submitting an answer', t => {
  const { sessions, answers, interruptions, tick } = setup(t, 'What would you change?');
  sessions[0].say(['Wait', false]);
  assert.equal(interruptions.length, 1);
  tick(6000);
  assert.deepEqual(answers, []);
  sessions[0].say(['Wait'], ['could you repeat that?']);
  tick(2100);
  assert.deepEqual(answers, ['Wait could you repeat that?']);
});
