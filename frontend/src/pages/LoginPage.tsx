import { useState, useRef, useEffect } from 'react';
import type { ChangeEvent, FormEvent, KeyboardEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { requestOtp, verifyOtp, ApiException } from '../lib/api';
import { useAuth } from '../lib/auth';
import { Input } from '../components/Input';
import { Button } from '../components/Button';

type Stage = 'email' | 'code';

export function LoginPage() {
  const navigate = useNavigate();
  const login = useAuth((s) => s.login);
  const existingToken = useAuth((s) => s.token);

  const [stage, setStage] = useState<Stage>('email');
  const [email, setEmail] = useState('');
  const [code, setCode] = useState<string[]>(['', '', '', '', '', '']);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const inputsRef = useRef<Array<HTMLInputElement | null>>([]);

  useEffect(() => {
    if (existingToken) navigate('/workspaces', { replace: true });
  }, [existingToken, navigate]);

  useEffect(() => {
    if (stage === 'code') inputsRef.current[0]?.focus();
  }, [stage]);

  const onRequest = async (e: FormEvent) => {
    e.preventDefault();
    if (!email.trim()) return;
    setSubmitting(true);
    setError(null);
    try {
      await requestOtp(email.trim());
      setStage('code');
    } catch (err) {
      const msg = err instanceof ApiException ? err.message : 'Unable to send code';
      setError(msg);
    } finally {
      setSubmitting(false);
    }
  };

  const onVerify = async (e: FormEvent) => {
    e.preventDefault();
    const joined = code.join('');
    if (joined.length !== 6) {
      setError('Enter the six-digit code');
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      const res = await verifyOtp(email.trim(), joined);
      login(res.token, email.trim(), res.expiresAt);
      navigate('/workspaces', { replace: true });
    } catch (err) {
      const msg = err instanceof ApiException ? err.message : 'Invalid code';
      setError(msg);
    } finally {
      setSubmitting(false);
    }
  };

  const onDigitChange = (idx: number, val: string) => {
    const digits = val.replace(/\D/g, '');
    if (!digits) {
      setCode((prev) => prev.map((c, i) => (i === idx ? '' : c)));
      return;
    }
    if (digits.length > 1) {
      // pasted
      const arr = digits.slice(0, 6).split('');
      setCode((prev) => {
        const next = [...prev];
        for (let i = 0; i < 6; i++) {
          next[i] = arr[i] ?? '';
        }
        return next;
      });
      const last = Math.min(arr.length, 6) - 1;
      inputsRef.current[last]?.focus();
      return;
    }
    setCode((prev) => prev.map((c, i) => (i === idx ? digits : c)));
    if (idx < 5) inputsRef.current[idx + 1]?.focus();
  };

  const onDigitKey = (idx: number, e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Backspace' && !code[idx] && idx > 0) {
      inputsRef.current[idx - 1]?.focus();
    }
    if (e.key === 'ArrowLeft' && idx > 0) inputsRef.current[idx - 1]?.focus();
    if (e.key === 'ArrowRight' && idx < 5) inputsRef.current[idx + 1]?.focus();
  };

  return (
    <div className="min-h-screen bg-paper-50 flex flex-col">
      <header className="px-8 py-6 flex items-center gap-2">
        <span className="inline-flex items-center justify-center h-7 w-7 rounded-md bg-ink-950 text-paper-50">
          <svg width="14" height="14" viewBox="0 0 20 20" fill="none" aria-hidden>
            <path d="M4 5.5C4 4.7 4.7 4 5.5 4h6L16 8.5v6c0 .8-.7 1.5-1.5 1.5h-9C4.7 16 4 15.3 4 14.5v-9z" stroke="currentColor" strokeWidth="1.3" />
            <path d="M11 4v3.5c0 .6.4 1 1 1H16" stroke="currentColor" strokeWidth="1.3" />
          </svg>
        </span>
        <span className="font-display text-[16px] text-ink-950 display-tight">ContentForge</span>
      </header>

      <div className="flex-1 flex items-center justify-center px-6">
        <div className="w-full max-w-[420px]">
          <div className="text-center mb-10">
            <h1
              className="font-display text-ink-950 display-tight"
              style={{ fontSize: 32, fontWeight: 600, lineHeight: 1.15 }}
            >
              {stage === 'email' ? 'Sign in to ContentForge' : 'Check your inbox'}
            </h1>
            <p className="mt-3 text-sm text-ink-500 text-balance">
              {stage === 'email'
                ? 'We will email you a six-digit code to sign in.'
                : (
                  <>
                    Enter the six-digit code we sent to{' '}
                    <span className="text-ink-700 font-medium">{email}</span>
                  </>
                )}
            </p>
          </div>

          <div className="card p-7">
            {stage === 'email' ? (
              <form onSubmit={onRequest} className="space-y-5">
                <Input
                  label="Email"
                  name="email"
                  type="email"
                  autoComplete="email"
                  autoFocus
                  value={email}
                  onChange={(e: ChangeEvent<HTMLInputElement>) => setEmail(e.target.value)}
                  placeholder="you@automateai.co.nz"
                  required
                  error={error ?? undefined}
                />
                <Button type="submit" className="w-full" loading={submitting}>
                  Send code
                </Button>
              </form>
            ) : (
              <form onSubmit={onVerify} className="space-y-5">
                <div>
                  <label className="field-label">Verification code</label>
                  <div className="flex gap-2 justify-between">
                    {code.map((digit, i) => (
                      <input
                        key={i}
                        ref={(el) => {
                          inputsRef.current[i] = el;
                        }}
                        type="text"
                        inputMode="numeric"
                        maxLength={i === 0 ? 6 : 1}
                        value={digit}
                        onChange={(e) => onDigitChange(i, e.target.value)}
                        onKeyDown={(e) => onDigitKey(i, e)}
                        className="h-12 w-11 text-center text-lg font-medium tracking-wider input-base"
                        aria-label={`Digit ${i + 1}`}
                      />
                    ))}
                  </div>
                  {error && <p className="mt-2 text-xs text-amber-700">{error}</p>}
                </div>

                <Button type="submit" className="w-full" loading={submitting}>
                  Verify and sign in
                </Button>

                <button
                  type="button"
                  onClick={() => {
                    setStage('email');
                    setCode(['', '', '', '', '', '']);
                    setError(null);
                  }}
                  className="block w-full text-center text-xs text-ink-500 hover:text-ink-950 transition-colors"
                >
                  Use a different email
                </button>
              </form>
            )}
          </div>

          <p className="mt-8 text-center text-xs text-ink-300">
            Trouble? Ask Andy.
          </p>
        </div>
      </div>
    </div>
  );
}
