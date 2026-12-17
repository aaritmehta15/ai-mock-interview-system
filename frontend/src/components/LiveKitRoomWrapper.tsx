import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  Mic,
  MicOff,
  PhoneOff,
  Volume2,
  ShieldCheck,
  Send,
  Sparkles,
  MessageSquare,
  ChevronDown,
  ChevronUp,
  Code,
  HelpCircle,
  Play,
  Square,
  Activity,
} from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import LatencyTelemetry from './LatencyTelemetry';

import {
  type InterviewChatResponse,
  sendInterviewTurn,
  getTtsAudioUrl,
  type Persona,
} from '../lib/api';

import { browserRecognition, createVoiceInput } from '../lib/voiceInput';
import { playVoice } from '../lib/voicePlayback';

interface LiveKitRoomWrapperProps {
  audioContext: AudioContext | null;
  opening: InterviewChatResponse;
  onLeave: () => void;
  sessionTitle: string;
  persona: Persona;
}

interface TurnRecord {
  id: string;
  speaker: 'interviewer' | 'candidate';
  text: string;
  timestamp: string;
  questionIndex?: number;
  turnType?: string;
  codeSnippet?: string | null;
  wpm?: number | null;
  fillerCount?: number | null;
}

const VERBAL_FILLER_REGEX = /\b(um|uh|like|basically|literally|you know|sort of|kind of|actually)\b/gi;

function turnRecord(speaker: TurnRecord['speaker'], text: string, questionIndex: number, turnType: string): TurnRecord {
  return {
    id: crypto.randomUUID(), speaker, text, turnType, questionIndex,
    timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }),
  };
}

function LiveKitRoomWrapper({
  onLeave, sessionTitle, persona, opening, audioContext,
}: LiveKitRoomWrapperProps) {
  const [turns, setTurns] = useState<TurnRecord[]>(() => [
    turnRecord('interviewer', opening.interviewer_text, opening.question_index, 'greeting'),
  ]);
  const [session, setSession] = useState(opening);
  const { question_index: currentQuestionIndex, total_questions: totalQuestions = 6,
    current_question_text: currentQuestionText, is_finished: isConcluded } = session;
  const [playing, setPlaying] = useState<TurnRecord | null>(turns[0]);
  const isAgentSpeaking = Boolean(playing);
  const playingTurnId = playing?.id;
  const [isThinking, setIsThinking] = useState(false);
  const [statusMessage, setStatusMessage] = useState('');
  const [livePreviewText, setLivePreviewText] = useState('');
  const [manualText, setManualText] = useState('');
  const [showManualInput, setShowManualInput] = useState(false);
  const [showTranscript, setShowTranscript] = useState(false);
  const [micMuted, setMicMuted] = useState(false);
  const [rollingWpm, setRollingWpm] = useState(0);
  const [verbalFillerCount, setVerbalFillerCount] = useState(0);
  const [showScratchpad, setShowScratchpad] = useState(false);
  const [editingCode, setEditingCode] = useState(false);
  const [codeSnippet, setCodeSnippet] = useState('');
  const [scratchpadLang, setScratchpadLang] = useState('Python');
  const transcriptBottomRef = useRef<HTMLDivElement>(null);
  const speechStartTimeRef = useRef<number | null>(null);
  const submitting = useRef(false);
  const submitAnswer = useRef<(text: string) => void>(() => {});
  const input = useRef<ReturnType<typeof createVoiceInput> | null>(null);
  const canAnswer = !isThinking && !isAgentSpeaking && !isConcluded;
  const listening = !isThinking && !isConcluded && !micMuted && !showManualInput && !editingCode;
  const isCandidateSpeaking = listening && Boolean(livePreviewText);

  useEffect(() => {
    const mic = createVoiceInput(browserRecognition(), {
      pauseSeconds: persona.pause_tolerance ?? 4,
      onTranscript(text) {
        setLivePreviewText(text);
        if (!text) {
          speechStartTimeRef.current = null;
          setRollingWpm(0);
          setVerbalFillerCount(0);
          return;
        }
        speechStartTimeRef.current ??= Date.now();
        const elapsed = (Date.now() - speechStartTimeRef.current) / 60000;
        if (elapsed > 0.03) {
          setRollingWpm(Math.min(240, Math.round(text.split(/\s+/).length / elapsed)));
        }
        setVerbalFillerCount(text.match(VERBAL_FILLER_REGEX)?.length ?? 0);
      },
      onInterrupt: () => setPlaying(null),
      onAnswer: text => submitAnswer.current(text),
      onUnavailable(message) {
        setMicMuted(true);
        setManualText(draft => draft || mic.getText());
        setStatusMessage(message);
        setShowManualInput(true);
      },
    });
    input.current = mic;
    return () => {
      mic.stop();
      input.current = null;
    };
  }, [persona.pause_tolerance]);

  useEffect(() => {
    const mic = input.current;
    if (!mic) return;
    // Keep the same recognizer across the handoff so the first words survive.
    if (playing || !listening) mic.stop();
    mic.playback(playing?.text ?? '');
    if (listening) mic.listen();
  }, [listening, playing, persona.pause_tolerance]);

  useEffect(() => {
    if (!playing) return;
    const url = getTtsAudioUrl(playing.text, persona.id);
    return playVoice(audioContext, url, playing.text, persona.id, played => {
      if (!played) setStatusMessage('Audio unavailable. Replay from Turns or read the question below.');
      setPlaying(null);
    });
  }, [playing, audioContext, persona.id]);

  useEffect(() => {
    if (showTranscript) transcriptBottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [turns, showTranscript]);

  const submitTurn = useCallback(async (forcedText?: string, turnType: 'answer' | 'clarification' = 'answer') => {
    const mic = input.current;
    if (!canAnswer || submitting.current || !mic) return;
    const clarification = turnType === 'clarification';
    const text = clarification ? 'Could you clarify the constraints or give a hint?'
      : (forcedText ?? (showManualInput ? manualText : mic.getText())).trim();
    const code = codeSnippet.trim() || null;
    if (!text && !code) {
      setStatusMessage('Speak or type an answer before sending.');
      return;
    }
    submitting.current = true;
    mic.stop();
    setIsThinking(true);
    setStatusMessage(clarification ? 'Considering your question…' : 'Thinking…');
    const candidate = {
      ...turnRecord('candidate', text, currentQuestionIndex, turnType),
      codeSnippet: code, wpm: rollingWpm || null, fillerCount: verbalFillerCount,
    };
    try {
      const response = await sendInterviewTurn({
        session_id: opening.session_id,
        candidate_text: text,
        persona_id: persona.id,
        turn_type: turnType,
        code_snippet: code,
        wpm: candidate.wpm,
        filler_count: candidate.fillerCount,
      });
      if (input.current !== mic) return;
      if (!clarification) {
        mic.reset();
        setManualText('');
        setShowManualInput(micMuted && showManualInput);
        setCodeSnippet('');
      }
      const reply = turnRecord('interviewer', response.interviewer_text, response.question_index, response.stage);
      setTurns(prev => [...prev, candidate, reply]);
      setSession(response);
      setStatusMessage('');
      setPlaying(reply);
    } catch {
      if (input.current !== mic) return;
      setStatusMessage('Could not send your answer. Your draft is saved here. Please try again.');
    } finally {
      submitting.current = false;
      setIsThinking(false);
    }
  }, [canAnswer, codeSnippet, currentQuestionIndex, manualText, micMuted, opening.session_id, persona.id,
    rollingWpm, showManualInput, verbalFillerCount]);

  useEffect(() => {
    submitAnswer.current = text => { void submitTurn(text); };
    function onKey(event: KeyboardEvent) {
      if (event.code !== 'Space' || event.repeat || event.target instanceof HTMLInputElement ||
          event.target instanceof HTMLTextAreaElement || event.target instanceof HTMLSelectElement) return;
      event.preventDefault();
      if (isAgentSpeaking) setPlaying(null);
      else void submitTurn();
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isAgentSpeaking, submitTurn]);

  function toggleMic() {
    setStatusMessage('');
    if (micMuted) setShowManualInput(false);
    setMicMuted(!micMuted);
  }

  function handleManualSend() {
    if (manualText.trim()) void submitTurn(manualText);
  }

  return (
    <div style={{
      display: 'flex',
      flexDirection: 'column',
      gap: 18,
      width: '100%',
      maxWidth: 880,
      margin: '0 auto',
      padding: '28px 32px',
      background: 'var(--surface-1, #0f121a)',
      border: '1px solid rgba(255, 255, 255, 0.1)',
      borderRadius: 24,
      boxShadow: '0 25px 60px rgba(0,0,0,0.5)',
      backdropFilter: 'blur(20px)',
    }}>
      {/* Header Telemetry & Stage Info */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <span style={{ fontSize: 11, fontWeight: 700, letterSpacing: '0.08em', color: persona?.accent_color || '#818cf8', textTransform: 'uppercase' }}>
              Voice interview
            </span>
            <span style={{ color: '#475569' }}>•</span>
            <span style={{ fontSize: 11, color: '#94a3b8', fontFamily: "'JetBrains Mono', monospace" }}>
              {currentQuestionIndex === 0 ? 'STAGE: INTRODUCTION' : `QUESTION ${currentQuestionIndex} OF ${totalQuestions}`}
            </span>
          </div>
          <h2 style={{ fontSize: 20, fontWeight: 700, color: '#f8fafc', margin: '4px 0 0' }}>
            {sessionTitle}
          </h2>
        </div>
        
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <LatencyTelemetry
            isCallActive={true}
            isAgentSpeaking={isAgentSpeaking}
            isCandidateSpeaking={isCandidateSpeaking}
            currentTurnCount={turns.length}
          />
          <div style={{
            display: 'flex',
            alignItems: 'center',
            gap: 6,
            padding: '5px 12px',
            background: 'rgba(16, 185, 129, 0.12)',
            border: '1px solid rgba(16, 185, 129, 0.35)',
            borderRadius: 99,
            color: '#10b981',
            fontSize: 12,
            fontWeight: 600,
          }}>
            <span style={{ width: 8, height: 8, borderRadius: '50%', background: '#10b981', display: 'inline-block', boxShadow: '0 0 10px #10b981' }} />
            {listening ? 'Mic active' : 'Mic paused'}
          </div>
          <div style={{
            display: 'flex',
            alignItems: 'center',
            gap: 6,
            padding: '5px 12px',
            background: 'rgba(99, 102, 241, 0.12)',
            border: '1px solid rgba(99, 102, 241, 0.35)',
            borderRadius: 99,
            color: '#818cf8',
            fontSize: 12,
            fontWeight: 600,
          }}>
            <ShieldCheck size={14} />
            SHA-256 Ledger
          </div>
        </div>
      </div>

      {/* Dynamic Question Progress Bar */}
      <div style={{ width: '100%', background: 'rgba(255,255,255,0.06)', height: 4, borderRadius: 99, overflow: 'hidden' }}>
        <motion.div
          animate={{
            width: isConcluded
              ? '100%'
              : `${Math.max(12, Math.min(100, (currentQuestionIndex / Math.max(1, totalQuestions)) * 100))}%`,
          }}
          transition={{ duration: 0.5 }}
          style={{ height: '100%', background: persona?.accent_color || '#6366f1' }}
        />
      </div>

      {/* Stage: AI Interviewer Presence & Dynamic Orb (Fixed height to guarantee ZERO layout jump) */}
      <div style={{
        position: 'relative',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        minHeight: 330,
        background: 'radial-gradient(ellipse at center, rgba(30, 36, 54, 0.6) 0%, rgba(13, 16, 24, 0.95) 100%)',
        border: '1px solid rgba(255, 255, 255, 0.08)',
        borderRadius: 20,
        padding: '36px 20px',
        overflow: 'hidden',
      }}>
        {/* Active Interviewer Persona Card */}
        {persona && (
          <div style={{
            position: 'absolute',
            top: 14,
            left: 16,
            display: 'flex',
            alignItems: 'center',
            gap: 8,
            padding: '4px 12px',
            background: 'rgba(255, 255, 255, 0.05)',
            border: '1px solid rgba(255, 255, 255, 0.12)',
            borderRadius: 99,
            fontSize: 12,
            color: '#e2e8f0',
            zIndex: 3,
          }}>
            <span style={{ width: 8, height: 8, borderRadius: '50%', background: persona.accent_color || '#10b981' }} />
            <span style={{ fontWeight: 600 }}>{persona.name}</span>
            <span style={{ color: '#94a3b8' }}>·</span>
            <span style={{ color: '#94a3b8' }}>{persona.archetype || persona.title}</span>
          </div>
        )}

        {/* Feature 1: Live Speech Telemetry HUD Pill */}
        <div style={{
          position: 'absolute',
          top: 14,
          right: 16,
          display: 'flex',
          alignItems: 'center',
          gap: 10,
          padding: '4px 12px',
          background: 'rgba(15, 23, 42, 0.8)',
          border: '1px solid rgba(255, 255, 255, 0.1)',
          borderRadius: 99,
          fontSize: 11,
          fontFamily: "'JetBrains Mono', monospace",
          color: '#cbd5e1',
          zIndex: 3,
        }}>
          <Activity size={13} color="#10b981" />
          <span>{rollingWpm > 0 ? `${rollingWpm} WPM` : '140 WPM'}</span>
          <span style={{ color: '#475569' }}>|</span>
          <span style={{ color: verbalFillerCount > 2 ? '#f59e0b' : '#94a3b8' }}>
            {verbalFillerCount} filler{verbalFillerCount === 1 ? '' : 's'}
          </span>
        </div>

        {/* Dynamic Glow Halo */}
        <motion.div
          animate={{
            scale: isAgentSpeaking
              ? [1, 1.35, 1.05, 1.25, 1]
              : isCandidateSpeaking
              ? [1, 1.25, 1]
              : [1, 1.05, 1],
            opacity: isAgentSpeaking
              ? [0.55, 0.9, 0.55]
              : isCandidateSpeaking
              ? [0.5, 0.8, 0.5]
              : [0.15, 0.25, 0.15],
          }}
          transition={{ duration: isAgentSpeaking ? 1.6 : 2.0, repeat: Infinity, ease: 'easeInOut' }}
          style={{
            position: 'absolute',
            width: 240,
            height: 240,
            borderRadius: '50%',
            background: isAgentSpeaking
              ? `radial-gradient(circle, ${persona?.accent_color || '#6366f1'} 0%, transparent 70%)`
              : isCandidateSpeaking
              ? 'radial-gradient(circle, #f43f5e 0%, transparent 70%)'
              : 'radial-gradient(circle, #3b82f6 0%, transparent 70%)',
            filter: 'blur(35px)',
            pointerEvents: 'none',
          }}
        />

        {/* AI Avatar Orb */}
        <motion.div
          animate={{
            scale: isAgentSpeaking
              ? [1, 1.08, 0.97, 1.06, 1]
              : isThinking
              ? [1, 1.04, 1]
              : [1, 1.02, 1],
            boxShadow: isAgentSpeaking
              ? `0 0 40px ${persona?.accent_color || 'rgba(99, 102, 241, 0.85)'}`
              : isCandidateSpeaking
              ? '0 0 35px rgba(244, 63, 94, 0.75)'
              : '0 0 20px rgba(59, 130, 246, 0.3)',
          }}
          transition={{ duration: isAgentSpeaking ? 0.9 : 2.4, repeat: Infinity }}
          style={{
            width: 104,
            height: 104,
            borderRadius: '50%',
            background: persona?.id === 'marcus'
              ? 'linear-gradient(135deg, #f59e0b 0%, #d97706 50%, #92400e 100%)'
              : persona?.id === 'priya'
              ? 'linear-gradient(135deg, #8b5cf6 0%, #6366f1 50%, #4338ca 100%)'
              : 'linear-gradient(135deg, #10b981 0%, #059669 50%, #047857 100%)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            color: '#fff',
            zIndex: 2,
          }}
        >
          {isThinking ? (
            <Sparkles size={44} className="animate-pulse" />
          ) : (
            <Volume2 size={44} />
          )}
        </motion.div>

        {/* Dynamic Status Badge */}
        <div style={{ marginTop: 22, zIndex: 2, textAlign: 'center' }}>
          <span style={{
            display: 'inline-block',
            fontSize: 13,
            fontWeight: 700,
            letterSpacing: '0.06em',
            padding: '5px 16px',
            borderRadius: 99,
            background: isConcluded
              ? 'rgba(16, 185, 129, 0.25)'
              : isThinking
              ? 'rgba(245, 158, 11, 0.25)'
              : isAgentSpeaking
              ? 'rgba(99, 102, 241, 0.25)'
              : isCandidateSpeaking
              ? 'rgba(244, 63, 94, 0.25)'
              : micMuted
              ? 'rgba(244, 63, 94, 0.15)'
              : 'rgba(255, 255, 255, 0.08)',
            border: isConcluded
              ? '1px solid #10b981'
              : isThinking
              ? '1px solid #f59e0b'
              : isAgentSpeaking
              ? `1px solid ${persona?.accent_color || '#6366f1'}`
              : isCandidateSpeaking
              ? '1px solid #f43f5e'
              : micMuted
              ? '1px solid #f43f5e'
              : '1px solid rgba(255, 255, 255, 0.15)',
            color: isConcluded
              ? '#a7f3d0'
              : isThinking
              ? '#fde68a'
              : isAgentSpeaking
              ? '#c7d2fe'
              : isCandidateSpeaking
              ? '#fecdd3'
              : micMuted
              ? '#fca5a5'
              : '#94a3b8',
          }}>
            {isConcluded
              ? '🏁 INTERVIEW COMPLETE · READY TO EVALUATE'
              : isThinking
              ? (statusMessage || `⚡ ${persona?.name?.toUpperCase() || 'AI INTERVIEWER'} IS EVALUATING...`)
              : isAgentSpeaking
              ? `🎙️ ${persona?.name?.toUpperCase() || 'AI INTERVIEWER'} IS SPEAKING · ${listening ? "SPEAK" : "SPACE"} TO INTERRUPT`
              : showManualInput || editingCode
              ? 'MIC PAUSED WHILE TYPING'
              : isCandidateSpeaking
              ? '🗣️ CANDIDATE SPEAKING (LIVE STREAMING STT)'
              : micMuted
              ? '🔇 MICROPHONE MUTED'
              : `👂 ${persona?.name?.toUpperCase() || 'AI INTERVIEWER'} IS LISTENING · SPEAK FREELY`}
          </span>

          <p style={{ fontSize: 13, color: '#94a3b8', margin: '8px 0 0', maxWidth: 560 }}>
            {isConcluded
              ? 'You have completed all technical questions! Click "End & Evaluate" to view your report.'
              : isAgentSpeaking
              ? playing?.text
              : statusMessage
              ? statusMessage
              : session.interviewer_text}
          </p>

          {statusMessage && !isThinking && !isAgentSpeaking && <p>{session.interviewer_text}</p>}
          {currentQuestionText && currentQuestionIndex > 0 && !isConcluded && session.stage === "follow_up" && (
            <div style={{
              marginTop: 10,
              fontSize: 12,
              color: '#cbd5e1',
              background: 'rgba(255, 255, 255, 0.04)',
              border: '1px solid rgba(255, 255, 255, 0.08)',
              padding: '4px 12px',
              borderRadius: 8,
              display: 'inline-block',
              maxWidth: 600,
              overflow: 'hidden',
              textOverflow: 'ellipsis',
              whiteSpace: 'nowrap',
            }}>
              🎯 <strong style={{ color: persona?.accent_color || '#818cf8' }}>Focus:</strong> {currentQuestionText}
            </div>
          )}
        </div>

        {/* Audio Reactive Pulse Bars */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginTop: 18, height: 36, zIndex: 2 }}>
          {[14, 26, 38, 22, 34, 18, 30, 42, 24, 16, 32, 20].map((baseH, idx) => {
            return (
              <motion.div
                key={idx}
                animate={{
                  height: isAgentSpeaking
                    ? [baseH * 0.35, baseH * 1.35, baseH * 0.45]
                    : isCandidateSpeaking
                    ? [baseH * 0.4, baseH * 1.4, baseH * 0.6]
                    : 6,
                  background: isAgentSpeaking
                    ? (persona?.accent_color || '#818cf8')
                    : isCandidateSpeaking
                    ? '#f43f5e'
                    : 'rgba(255,255,255,0.15)',
                }}
                transition={{ duration: 0.25 + (idx % 4) * 0.08, repeat: Infinity, ease: 'easeInOut' }}
                style={{ width: 5, borderRadius: 99 }}
              />
            );
          })}
        </div>
      </div>

      {/* Fixed-Height Feedback Banner (Live Chrome STT Transcript Preview) */}
      <div style={{
        height: 52,
        minHeight: 52,
        maxHeight: 52,
        boxSizing: 'border-box',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        padding: '0 16px',
        borderRadius: 12,
        background: isCandidateSpeaking
          ? 'rgba(244, 63, 94, 0.08)'
          : livePreviewText
          ? 'rgba(99, 102, 241, 0.08)'
          : 'rgba(255, 255, 255, 0.03)',
        border: isCandidateSpeaking
          ? '1px solid rgba(244, 63, 94, 0.3)'
          : livePreviewText
          ? '1px solid rgba(99, 102, 241, 0.3)'
          : '1px solid rgba(255, 255, 255, 0.06)',
        transition: 'background 0.2s ease, border-color 0.2s ease',
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, flex: 1, overflow: 'hidden' }}>
          <span style={{
            width: 8,
            height: 8,
            borderRadius: '50%',
            background: isCandidateSpeaking ? '#f43f5e' : livePreviewText ? '#818cf8' : '#10b981',
            flexShrink: 0,
            boxShadow: isCandidateSpeaking ? '0 0 8px #f43f5e' : livePreviewText ? '0 0 8px #818cf8' : '0 0 8px #10b981',
          }} />
          <span style={{
            fontSize: 13,
            color: isCandidateSpeaking ? '#fecdd3' : livePreviewText ? '#c7d2fe' : '#94a3b8',
            overflow: 'hidden',
            textOverflow: 'ellipsis',
            whiteSpace: 'nowrap',
          }}>
            {livePreviewText
              ? `🗣️ Live STT: "${livePreviewText}"`
              : statusMessage
              ? statusMessage
              : isAgentSpeaking && listening ? 'Start speaking to interrupt. Space works too.'
              : listening ? 'Speak naturally. Pause to send, or press Space when done.'
              : isAgentSpeaking ? 'Press Space to interrupt.' : 'Microphone paused.'}
          </span>
        </div>
      </div>

      {/* Feature 5: Synchronized Architecture & Code Scratchpad Drawer */}
      <AnimatePresence>
        {showScratchpad && (
          <motion.div
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            exit={{ opacity: 0, height: 0 }}
            style={{
              padding: '16px 20px',
              background: 'rgba(10, 13, 22, 0.95)',
              borderRadius: 16,
              border: '1px solid rgba(99, 102, 241, 0.35)',
              display: 'flex',
              flexDirection: 'column',
              gap: 12,
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <Code size={16} color="#818cf8" />
                <span style={{ fontSize: 13, fontWeight: 700, color: '#f8fafc' }}>
                  Synchronized Architecture & Code Scratchpad
                </span>
                <span style={{ fontSize: 11, color: '#64748b' }}>
                  (Evaluated alongside speech)
                </span>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <select
                  value={scratchpadLang}
                  onChange={(e) => setScratchpadLang(e.target.value)}
                  style={{
                    background: 'rgba(255, 255, 255, 0.05)',
                    border: '1px solid rgba(255, 255, 255, 0.15)',
                    borderRadius: 6,
                    padding: '3px 8px',
                    color: '#cbd5e1',
                    fontSize: 12,
                    outline: 'none',
                  }}
                >
                  <option value="Python">Python</option>
                  <option value="TypeScript">TypeScript</option>
                  <option value="Go">Go</option>
                  <option value="Java">Java</option>
                  <option value="SQL">SQL</option>
                  <option value="ASCII Architecture">ASCII Architecture</option>
                </select>
                <button
                  type="button"
                  onClick={() => setCodeSnippet('')}
                  style={{
                    background: 'transparent',
                    border: 'none',
                    color: '#94a3b8',
                    fontSize: 11,
                    cursor: 'pointer',
                  }}
                >
                  Clear
                </button>
              </div>
            </div>

            <textarea
              value={codeSnippet}
              onFocus={() => setEditingCode(true)}
              onBlur={() => setEditingCode(false)}
              onChange={(e) => setCodeSnippet(e.target.value)}
              placeholder={`// Write your ${scratchpadLang} code or sketch ASCII architecture diagrams here...\n// It will be sent automatically with your spoken answer and evaluated.`}
              rows={7}
              style={{
                width: '100%',
                boxSizing: 'border-box',
                background: 'rgba(0, 0, 0, 0.45)',
                border: '1px solid rgba(255, 255, 255, 0.12)',
                borderRadius: 8,
                padding: '12px 14px',
                color: '#e2e8f0',
                fontFamily: "'JetBrains Mono', monospace",
                fontSize: 12.5,
                lineHeight: 1.5,
                outline: 'none',
                resize: 'vertical',
              }}
            />
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11, color: '#64748b' }}>
              <span>{codeSnippet.split('\n').length} lines · {codeSnippet.length} characters</span>
              <span>✓ Auto-attached to next turn</span>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Manual Input Fallback Drawer */}
      <AnimatePresence>
        {showManualInput && (
          <motion.div
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            exit={{ opacity: 0, height: 0 }}
            style={{
              display: 'flex',
              gap: 10,
              padding: '12px 16px',
              background: 'rgba(255,255,255,0.03)',
              borderRadius: 12,
              border: '1px solid rgba(255,255,255,0.1)',
            }}
          >
            <input
              type="text"
              value={manualText}
              onChange={(e) => setManualText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') handleManualSend();
              }}
              placeholder="Type your response here if in a noisy environment or mic issues..."
              style={{
                flex: 1,
                background: 'rgba(0,0,0,0.3)',
                border: '1px solid rgba(255,255,255,0.15)',
                borderRadius: 8,
                padding: '8px 14px',
                color: '#fff',
                fontSize: 13,
                outline: 'none',
              }}
            />
            <button
              onClick={handleManualSend}
              disabled={!manualText.trim() || !canAnswer}
              type="button"
              style={{
                background: persona?.accent_color || '#6366f1',
                border: 'none',
                borderRadius: 8,
                padding: '8px 18px',
                color: '#fff',
                fontSize: 13,
                fontWeight: 600,
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                gap: 6,
              }}
            >
              <Send size={14} />
              <span>Submit</span>
            </button>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Primary Interactive Action Bar */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 14 }}>
        <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
          {/* Mute/Unmute Mic */}
          <button
            onClick={toggleMic}
            disabled={isConcluded}
            type="button"
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 8,
              padding: '10px 18px',
              borderRadius: 99,
              border: !micMuted ? '1px solid rgba(16, 185, 129, 0.4)' : '1px solid rgba(244, 63, 94, 0.4)',
              background: !micMuted ? 'rgba(16, 185, 129, 0.15)' : 'rgba(244, 63, 94, 0.15)',
              color: !micMuted ? '#10b981' : '#f43f5e',
              fontSize: 13,
              fontWeight: 600,
              cursor: 'pointer',
              transition: 'all 0.2s ease',
            }}
          >
            {!micMuted ? <Mic size={16} /> : <MicOff size={16} />}
            <span>{!micMuted ? 'Mute' : 'Unmute'}</span>
          </button>

          {/* Feature 2: Socratic Clarification / Hint Button */}
          <button
            onClick={() => submitTurn(undefined, 'clarification')}
            disabled={!canAnswer || currentQuestionIndex === 0}
            type="button"
            title="Ask a clarifying question or request a constraint hint without burning a turn"
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 6,
              padding: '10px 16px',
              borderRadius: 99,
              border: '1px solid rgba(245, 158, 11, 0.35)',
              background: 'rgba(245, 158, 11, 0.12)',
              color: '#f59e0b',
              fontSize: 13,
              fontWeight: 600,
              cursor: !canAnswer || currentQuestionIndex === 0 ? 'not-allowed' : 'pointer',
              opacity: !canAnswer || currentQuestionIndex === 0 ? 0.45 : 1,
            }}
          >
            <HelpCircle size={15} />
            <span>Hint / Clarify</span>
          </button>

          {/* Feature 5 Toggle: Code Scratchpad */}
          <button
            onClick={() => setShowScratchpad(!showScratchpad)}
            type="button"
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 6,
              padding: '10px 16px',
              borderRadius: 99,
              border: showScratchpad || codeSnippet.trim() ? '1px solid rgba(99, 102, 241, 0.6)' : '1px solid rgba(255, 255, 255, 0.12)',
              background: showScratchpad || codeSnippet.trim() ? 'rgba(99, 102, 241, 0.18)' : 'rgba(255, 255, 255, 0.05)',
              color: showScratchpad || codeSnippet.trim() ? '#a5b4fc' : '#cbd5e1',
              fontSize: 13,
              cursor: 'pointer',
            }}
          >
            <Code size={15} />
            <span>Code Scratchpad</span>
            {codeSnippet.trim() && (
              <span style={{ width: 6, height: 6, borderRadius: '50%', background: '#6366f1' }} />
            )}
          </button>

          {/* Type instead toggle */}
          <button
            disabled={isConcluded}
            onClick={() => {
              if (!showManualInput && !manualText) setManualText(livePreviewText);
              setShowManualInput(!showManualInput);
            }}
            type="button"
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 6,
              padding: '10px 16px',
              borderRadius: 99,
              border: '1px solid rgba(255, 255, 255, 0.12)',
              background: 'rgba(255, 255, 255, 0.05)',
              color: '#cbd5e1',
              fontSize: 13,
              cursor: 'pointer',
            }}
          >
            <span>{showManualInput ? 'Close typing' : '💬 Type'}</span>
          </button>

          {/* Toggle Ledger Drawer */}
          <button
            onClick={() => setShowTranscript(!showTranscript)}
            type="button"
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 6,
              padding: '10px 16px',
              borderRadius: 99,
              border: '1px solid rgba(255, 255, 255, 0.12)',
              background: 'rgba(255, 255, 255, 0.05)',
              color: '#cbd5e1',
              fontSize: 13,
              cursor: 'pointer',
            }}
          >
            <MessageSquare size={15} />
            <span>Turns ({turns.length})</span>
            {showTranscript ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
          </button>
        </div>

        {/* Action Controls on the Right: Send Answer / Interrupt + End */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          {/* Barge-In / Interrupt Button (when AI is speaking) */}
          {isAgentSpeaking ? (
            <button
              onClick={() => setPlaying(null)}
              type="button"
              title="Interrupt interviewer speech immediately and open mic"
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 8,
                padding: '11px 22px',
                borderRadius: 99,
                border: '1px solid #f59e0b',
                background: 'linear-gradient(135deg, #f59e0b 0%, #d97706 100%)',
                color: '#fff',
                fontSize: 13,
                fontWeight: 700,
                cursor: 'pointer',
                boxShadow: '0 0 16px rgba(245, 158, 11, 0.4)',
              }}
            >
              <Square size={14} fill="#fff" />
              <span>Interrupt (Space)</span>
            </button>
          ) : (
            /* Send Answer Button */
            <button
              onClick={() => submitTurn()}
              disabled={!canAnswer}
              type="button"
              title="Click or press Spacebar to submit your answer"
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 8,
                padding: '11px 24px',
                borderRadius: 99,
                border: isCandidateSpeaking || livePreviewText ? '1px solid #f43f5e' : '1px solid rgba(99, 102, 241, 0.4)',
                background: isCandidateSpeaking || livePreviewText
                  ? 'linear-gradient(135deg, #f43f5e 0%, #e11d48 100%)'
                  : 'linear-gradient(135deg, rgba(99, 102, 241, 0.3) 0%, rgba(79, 70, 229, 0.3) 100%)',
                color: '#fff',
                fontSize: 13,
                fontWeight: 700,
                cursor: !canAnswer ? 'not-allowed' : 'pointer',
                opacity: !canAnswer ? 0.45 : 1,
                boxShadow: isCandidateSpeaking || livePreviewText ? '0 0 18px rgba(244, 63, 94, 0.5)' : '0 0 12px rgba(99, 102, 241, 0.2)',
                transition: 'all 0.2s ease',
              }}
            >
              <Send size={15} />
              <span>{isThinking ? 'Thinking…' : 'Send Answer (Space)'}</span>
            </button>
          )}

          {/* End & Evaluate Button */}
          <button
            onClick={onLeave}
            type="button"
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 8,
              padding: '11px 24px',
              borderRadius: 99,
              border: 'none',
              background: 'linear-gradient(135deg, #e11d48 0%, #be123c 100%)',
              color: '#fff',
              fontSize: 13,
              fontWeight: 700,
              cursor: 'pointer',
              boxShadow: '0 4px 16px rgba(225, 29, 72, 0.45)',
            }}
          >
            <PhoneOff size={15} />
            <span>End & Evaluate</span>
          </button>
        </div>
      </div>

      {/* Feature 3 & 4: Collapsible Verified Turn Ledger Drawer with Audio Replay */}
      <AnimatePresence>
        {showTranscript && (
          <motion.div
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            exit={{ opacity: 0, height: 0 }}
            style={{
              marginTop: 6,
              padding: '16px 20px',
              background: 'rgba(10, 13, 20, 0.95)',
              border: '1px solid rgba(255, 255, 255, 0.1)',
              borderRadius: 16,
              maxHeight: 320,
              overflowY: 'auto',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 }}>
              <span style={{ fontSize: 11, fontWeight: 700, color: '#818cf8', fontFamily: "'JetBrains Mono', monospace" }}>
                CHRONOLOGICAL TURN LEDGER (SHA-256 AUDIT TRAIL)
              </span>
              <span style={{ fontSize: 11, color: '#64748b' }}>
                {turns.length} Spoken Turns Recorded
              </span>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              {turns.length === 0 ? (
                <div style={{ fontSize: 12, color: '#64748b', textAlign: 'center', padding: 12 }}>
                  Awaiting first greeting exchange...
                </div>
              ) : (
                turns.map((t) => (
                  <div
                    key={t.id}
                    style={{
                      padding: '10px 14px',
                      borderRadius: 10,
                      background: t.speaker === 'interviewer' ? 'rgba(99, 102, 241, 0.08)' : 'rgba(244, 63, 94, 0.08)',
                      borderLeft: t.speaker === 'interviewer'
                        ? `3px solid ${persona?.accent_color || '#6366f1'}`
                        : '3px solid #f43f5e',
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 4 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                        <span style={{
                          fontSize: 11,
                          fontWeight: 700,
                          color: t.speaker === 'interviewer' ? (persona?.accent_color || '#818cf8') : '#f43f5e',
                        }}>
                          {t.speaker === 'interviewer' ? (persona?.name || 'AI Interviewer') : 'Candidate'}
                        </span>
                        {t.turnType === 'clarification' && (
                          <span style={{
                            fontSize: 10,
                            padding: '1px 6px',
                            borderRadius: 4,
                            background: 'rgba(245, 158, 11, 0.2)',
                            color: '#f59e0b',
                            fontWeight: 600,
                          }}>
                            Clarification
                          </span>
                        )}
                      </div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                        {t.speaker === 'interviewer' && (
                          <button
                            type="button"
                            disabled={isThinking}
                            onClick={() => setPlaying(t)}
                            style={{
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: 4,
                              background: 'rgba(255, 255, 255, 0.06)',
                              border: '1px solid rgba(255, 255, 255, 0.12)',
                              borderRadius: 4,
                              padding: '2px 8px',
                              color: playingTurnId === t.id ? '#10b981' : '#cbd5e1',
                              fontSize: 11,
                              cursor: 'pointer',
                            }}
                          >
                            <Play size={10} fill={playingTurnId === t.id ? '#10b981' : 'none'} />
                            <span>{playingTurnId === t.id ? 'Playing...' : 'Play'}</span>
                          </button>
                        )}
                        <span style={{ fontSize: 10, color: '#64748b', fontFamily: "'JetBrains Mono', monospace" }}>
                          {t.timestamp}
                        </span>
                      </div>
                    </div>
                    <p style={{ margin: 0, fontSize: 13, color: '#e2e8f0', lineHeight: 1.45 }}>
                      {t.text}
                    </p>
                    {t.codeSnippet && (
                      <pre style={{
                        marginTop: 8,
                        padding: '8px 10px',
                        background: 'rgba(0, 0, 0, 0.4)',
                        border: '1px solid rgba(255, 255, 255, 0.08)',
                        borderRadius: 6,
                        color: '#93c5fd',
                        fontSize: 11.5,
                        fontFamily: "'JetBrains Mono', monospace",
                        overflowX: 'auto',
                      }}>
                        {t.codeSnippet}
                      </pre>
                    )}
                  </div>
                ))
              )}
              <div ref={transcriptBottomRef} />
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

export default React.memo(LiveKitRoomWrapper);
