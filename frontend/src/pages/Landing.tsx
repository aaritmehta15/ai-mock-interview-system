import { useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import {
  Mic,
  ArrowRight,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';

export default function Landing() {
  const navigate = useNavigate();
  const { user, signInWithGoogle } = useAuth();
  return (
    <div style={{ background: '#08090d', minHeight: '100vh', color: '#f8fafc', overflowX: 'hidden' }}>
      {/* Top Engineering Nav */}
      <header
        style={{
          borderBottom: '1px solid rgba(255, 255, 255, 0.08)',
          background: 'rgba(8, 9, 13, 0.8)',
          backdropFilter: 'blur(16px)',
          position: 'sticky',
          top: 0,
          zIndex: 50,
        }}
      >
        <div
          className="studio-container"
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            minHeight: 64,
            flexWrap: 'wrap',
            paddingBlock: 10,
            gap: 10,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <div
              style={{
                width: 32,
                height: 32,
                borderRadius: 8,
                background: 'linear-gradient(135deg, #4f46e5 0%, #3b82f6 100%)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                color: '#fff',
                boxShadow: '0 0 12px rgba(79, 70, 229, 0.4)',
              }}
            >
              <Mic size={18} />
            </div>
            <span style={{ fontFamily: "'Space Grotesk', sans-serif", fontWeight: 700, fontSize: 16, letterSpacing: '-0.02em' }}>
              AI MOCK INTERVIEWER
            </span>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
            {user ? (
              <button
                onClick={() => navigate('/setup')}
                className="btn-primary"
              >
                Start Mock Interview
                <ArrowRight size={15} />
              </button>
            ) : (
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <button
                  onClick={signInWithGoogle}
                  className="btn-secondary"
                  style={{ fontSize: 12 }}
                >
                  Sign in
                </button>
                <button
                  onClick={() => navigate('/setup')}
                  className="btn-primary"
                >
                  Start as Guest
                  <ArrowRight size={15} />
                </button>
              </div>
            )}
          </div>
        </div>
      </header>

      {/* Hero Section */}
      <section style={{ position: 'relative', padding: '100px 0 80px', textAlign: 'center', overflow: 'hidden' }}>
        {/* Subtle background ambient mesh */}
        <div
          style={{
            position: 'absolute',
            top: '-20%',
            left: '50%',
            transform: 'translateX(-50%)',
            width: 700,
            height: 450,
            background: 'radial-gradient(circle, rgba(79, 70, 229, 0.15) 0%, rgba(56, 189, 248, 0.05) 50%, transparent 70%)',
            filter: 'blur(80px)',
            pointerEvents: 'none',
            zIndex: 0,
          }}
        />

        <div className="studio-container" style={{ position: 'relative', zIndex: 1 }}>
          <motion.h1
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.55, delay: 0.08 }}
            style={{
              fontSize: 'clamp(38px, 5.5vw, 68px)',
              fontWeight: 800,
              letterSpacing: '-0.03em',
              lineHeight: 1.1,
              maxWidth: 960,
              margin: '0 auto 24px',
            }}
          >
            Practice technical interviews{' '}
            <span
              style={{
                background: 'linear-gradient(135deg, #a5b4fc 0%, #38bdf8 50%, #34d399 100%)',
                WebkitBackgroundClip: 'text',
                WebkitTextFillColor: 'transparent',
              }}
            >
              out loud.
            </span>
          </motion.h1>

          <motion.p
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.5, delay: 0.16 }}
            style={{
              fontSize: 18,
              color: '#94a3b8',
              maxWidth: 720,
              margin: '0 auto 40px',
              lineHeight: 1.65,
            }}
          >
            Choose a role and an interviewer. Answer questions by voice, then review your answers and see where to improve.
          </motion.p>

          <motion.div
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.5, delay: 0.24 }}
            style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 14, flexWrap: 'wrap' }}
          >
            <button
              onClick={() => navigate('/setup')}
              className="btn-primary"
              style={{ fontSize: 15, padding: '14px 32px' }}
            >
              Start Your Mock Interview
              <ArrowRight size={18} />
            </button>
            <button
              onClick={() => navigate('/history')}
              className="btn-secondary"
              style={{ fontSize: 15, padding: '14px 26px' }}
            >
              Interview history
            </button>
          </motion.div>

        </div>
      </section>

      <section className="studio-container" style={{ paddingBottom: 72 }}>
        <h2 style={{ fontSize: 26, textAlign: 'center', marginBottom: 24 }}>How it works</h2>
        <ol style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 250px), 1fr))', gap: 20, padding: 0, listStyle: 'none' }}>
          {[
            ['Set your goal', 'Choose a company, role and experience level. Add your resume for questions about your projects.'],
            ['Talk it through', 'Explain your thinking out loud. You can interrupt, ask for clarification or type an answer.'],
            ['Review your answers', 'Read the transcript and check the feedback for each question you reached.'],
          ].map(([title, detail], index) => (
            <li className="studio-card" key={title} style={{ padding: 24 }}>
              <h3 style={{ fontSize: 18, marginBottom: 10 }}>
                <span style={{ color: '#a5b4fc', marginRight: 10 }}>{index + 1}.</span>{title}
              </h3>
              <p style={{ color: '#94a3b8', lineHeight: 1.6 }}>{detail}</p>
            </li>
          ))}
        </ol>
      </section>
    </div>
  );
}
