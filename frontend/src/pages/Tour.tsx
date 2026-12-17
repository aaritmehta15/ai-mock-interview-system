import { useState, type ElementType } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Compass,
  ArrowRight,
  ArrowLeft,
  Users,
  Mic,
  FileText,
} from 'lucide-react';

interface TourStep {
  id: number;
  title: string;
  badge: string;
  badgeColor: string;
  headline: string;
  description: string;
  icon: ElementType;
  illustration: {
    tag: string;
    items: { label: string; value: string; detail?: string }[];
  };
}

const TOUR_STEPS: TourStep[] = [
  {
    id: 1,
    title: 'Getting started',
    badge: 'STEP 1',
    badgeColor: 'status-pill-cyan',
    headline: 'Choose what you want to practice.',
    description: 'Start with a suggested role or enter your own. You can change the company and role before the interview begins.',
    icon: Compass,
    illustration: {
      tag: 'YOUR INTERVIEW',
      items: [
        { label: 'Setup', value: 'Choose a role and focus' },
        { label: 'Practice', value: 'Talk with an AI interviewer' },
        { label: 'Feedback', value: 'Review your answers' },
      ],
    },
  },
  {
    id: 2,
    title: 'Your experience',
    badge: 'STEP 2',
    badgeColor: 'status-pill-emerald',
    headline: 'Bring your projects into the interview.',
    description: 'Upload a resume or describe a project you want to discuss. You can also skip this step.',
    icon: FileText,
    illustration: {
      tag: 'EXAMPLE SETUP',
      items: [
        { label: 'Role', value: 'Backend engineer' },
        { label: 'Language', value: 'Python' },
        { label: 'Project', value: 'A search feature for a bookstore' },
      ],
    },
  },
  {
    id: 3,
    title: 'Interviewers',
    badge: 'STEP 3',
    badgeColor: 'status-pill-purple',
    headline: 'Pick an interviewing style.',
    description: 'Choose a supportive conversation or a more challenging technical interview.',
    icon: Users,
    illustration: {
      tag: 'AI INTERVIEWERS',
      items: [
        { label: 'Alex Rivera', value: 'Offers hints as you work through a problem' },
        { label: 'Marcus Vance', value: 'Challenges assumptions and design choices' },
        { label: 'Priya Sharma', value: 'Asks for precise answers about performance' },
      ],
    },
  },
  {
    id: 4,
    title: 'Interview and feedback',
    badge: 'STEPS 4 & 5',
    badgeColor: 'status-pill-amber',
    headline: 'Talk through your answers and review your feedback.',
    description:
      'Speak naturally and pause when you finish. Ask for a hint or move to the next question when you need to.',
    icon: Mic,
    illustration: {
      tag: 'DURING YOUR INTERVIEW',
      items: [
        { label: 'Interrupt', value: 'Start speaking or press Space' },
        { label: 'Repeat', value: 'Ask “Can you repeat that?”' },
        { label: 'Move on', value: 'Say “Next question”' },
        { label: 'Finish', value: 'Select End & Evaluate to see your report' },
      ],
    },
  },
];

export default function Tour() {
  const [currentStep, setCurrentStep] = useState(0);
  const navigate = useNavigate();

  const step = TOUR_STEPS[currentStep];
  const isFirst = currentStep === 0;
  const isLast = currentStep === TOUR_STEPS.length - 1;

  const handleNext = () => {
    if (isLast) {
      navigate('/dashboard');
    } else {
      setCurrentStep((prev) => prev + 1);
    }
  };

  const handlePrev = () => {
    if (!isFirst) {
      setCurrentStep((prev) => prev - 1);
    }
  };

  const handleSkip = () => {
    navigate('/dashboard');
  };

  const IconComponent = step.icon;

  return (
    <div
      style={{
        minHeight: '100vh',
        background: 'radial-gradient(ellipse at 50% 15%, #131726 0%, #08090d 75%)',
        color: '#f8fafc',
        padding: '40px 24px',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <div style={{ maxWidth: 860, width: '100%' }}>
        {/* Top Progress Bar */}
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 24 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <span
              style={{
                fontFamily: "'Space Grotesk', sans-serif",
                fontWeight: 700,
                fontSize: 14,
                letterSpacing: '0.05em',
                color: '#818cf8',
              }}
            >
              SYSTEM TOUR
            </span>
            <span style={{ color: '#475569' }}>/</span>
            <span style={{ fontSize: 13, color: '#94a3b8' }}>
              Step {currentStep + 1} of {TOUR_STEPS.length}
            </span>
          </div>

          <button
            type="button"
            onClick={handleSkip}
            style={{
              background: 'none',
              border: 'none',
              color: '#64748b',
              fontSize: 13,
              cursor: 'pointer',
              fontWeight: 500,
              padding: '4px 8px',
            }}
          >
            Skip to Dashboard →
          </button>
        </div>

        {/* Step Indicator Bullets */}
        <div style={{ display: 'flex', gap: 8, marginBottom: 32 }}>
          {TOUR_STEPS.map((s, idx) => (
            <div
              key={s.id}
              onClick={() => setCurrentStep(idx)}
              style={{
                flex: 1,
                height: 4,
                borderRadius: 2,
                background:
                  idx === currentStep
                    ? '#6366f1'
                    : idx < currentStep
                    ? '#38bdf8'
                    : 'rgba(255, 255, 255, 0.1)',
                cursor: 'pointer',
                transition: 'all 0.25s ease',
              }}
            />
          ))}
        </div>

        {/* Main Tour Card */}
        <div
          className="studio-card"
          style={{
            padding: 40,
            background: 'rgba(14, 18, 28, 0.85)',
            border: '1px solid rgba(255, 255, 255, 0.1)',
            boxShadow: '0 20px 50px rgba(0, 0, 0, 0.5)',
          }}
        >
          <div style={{ display: 'grid', gridTemplateColumns: '1.2fr 1fr', gap: 36, alignItems: 'center' }}>
            {/* Left Column: Description & Explanation */}
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 16 }}>
                <div
                  style={{
                    width: 36,
                    height: 36,
                    borderRadius: 10,
                    background: 'rgba(99, 102, 241, 0.15)',
                    border: '1px solid rgba(99, 102, 241, 0.3)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    color: '#818cf8',
                  }}
                >
                  <IconComponent size={20} />
                </div>
                <span className={`status-pill ${step.badgeColor}`}>
                  {step.badge}
                </span>
              </div>

              <h2
                style={{
                  fontSize: 24,
                  fontWeight: 700,
                  fontFamily: "'Space Grotesk', sans-serif",
                  lineHeight: 1.3,
                  marginBottom: 14,
                  color: '#f8fafc',
                }}
              >
                {step.headline}
              </h2>

              <p
                style={{
                  fontSize: 14,
                  color: '#94a3b8',
                  lineHeight: 1.6,
                  marginBottom: 24,
                }}
              >
                {step.description}
              </p>

              <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                {!isFirst && (
                  <button
                    type="button"
                    onClick={handlePrev}
                    className="btn-secondary"
                    style={{ padding: '10px 18px' }}
                  >
                    <ArrowLeft size={16} />
                    <span>Previous</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={handleNext}
                  className="btn-primary"
                  style={{ padding: '10px 22px' }}
                >
                  <span>{isLast ? 'Begin Assessment Journey' : 'Next Discovery'}</span>
                  <ArrowRight size={16} />
                </button>
              </div>
            </div>

            {/* Right Column: Interactive Diagram / Visual Spec */}
            <div
              style={{
                background: '#090c12',
                border: '1px solid rgba(255, 255, 255, 0.08)',
                borderRadius: 14,
                padding: 20,
              }}
            >
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  borderBottom: '1px solid rgba(255, 255, 255, 0.06)',
                  paddingBottom: 10,
                  marginBottom: 14,
                }}
              >
                <span
                  style={{
                    fontFamily: "'JetBrains Mono', monospace",
                    fontSize: 11,
                    fontWeight: 600,
                    color: '#818cf8',
                    letterSpacing: '0.05em',
                  }}
                >
                  {step.illustration.tag}
                </span>
                <span style={{ fontSize: 11, color: '#475569' }}>ACTIVE SPEC</span>
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                {step.illustration.items.map((item, i) => (
                  <div
                    key={i}
                    style={{
                      background: 'rgba(255, 255, 255, 0.02)',
                      border: '1px solid rgba(255, 255, 255, 0.04)',
                      borderRadius: 8,
                      padding: '10px 12px',
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 2 }}>
                      <span style={{ fontSize: 12, fontWeight: 600, color: '#e2e8f0' }}>
                        {item.label}
                      </span>
                      <span
                        style={{
                          fontSize: 11,
                          fontFamily: "'JetBrains Mono', monospace",
                          color: '#38bdf8',
                        }}
                      >
                        {item.value}
                      </span>
                    </div>
                    {item.detail && (
                      <span style={{ fontSize: 11, color: '#64748b' }}>
                        {item.detail}
                      </span>
                    )}
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
