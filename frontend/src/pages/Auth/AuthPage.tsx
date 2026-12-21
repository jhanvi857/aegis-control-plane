import React, { useState } from 'react';
import { useAuthStore } from '../../store/useAuthStore';
import {
  Shield,
  Lock,
  Mail,
  User,
  KeyRound,
  ArrowRight,
  Cpu,
  AlertTriangle,
  Loader2,
  CheckCircle2,
} from 'lucide-react';

export const AuthPage: React.FC = () => {
  const { login, signup, isLoading, error, clearError } = useAuthStore();
  const [isSignUp, setIsSignUp] = useState(false);

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  const [role] = useState('SecOps Lead');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    clearError();

    if (isSignUp) {
      if (!name.trim() || !email.trim() || !password.trim()) return;
      await signup(name, email, password, role);
    } else {
      if (!email.trim() || !password.trim()) return;
      await login(email, password);
    }
  };

  return (
    <div className="min-h-screen bg-[#0B0E14] text-[#E6EDF7] flex flex-col justify-center items-center px-4 py-8 font-sans">
      {/* Brand Header */}
      <div className="mb-6 text-center">
        <div className="inline-flex items-center justify-center p-3 bg-[#121722] border border-[#1E2635] rounded mb-3">
          <Shield className="w-7 h-7 text-[#38BDF8]" />
        </div>
        <div className="flex items-center justify-center space-x-2">
          <h1 className="text-xl font-bold tracking-tight text-[#E6EDF7] uppercase">
            AEGIS CONTROL PLANE
          </h1>
          <span className="text-[10px] bg-[#121722] text-[#8B97AB] border border-[#1E2635] px-2 py-0.5 rounded font-mono font-semibold tracking-wide uppercase">
            SECURED
          </span>
        </div>
        <p className="text-xs text-[#8B97AB] mt-1 max-w-md">
          Self-Healing Distributed Systems Platform. Authorized Operator Authentication Required.
        </p>
      </div>

      {/* Main Auth Card */}
      <div className="w-full max-w-md bg-[#121722] border border-[#1E2635] rounded p-6 sm:p-8">
        {/* Sign In vs Sign Up Tabs */}
        <div className="flex p-1 bg-[#0B0E14] border border-[#1E2635] rounded mb-5">
          <button
            type="button"
            onClick={() => {
              setIsSignUp(false);
              clearError();
            }}
            className={`flex-1 py-1.5 text-xs font-semibold rounded transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#38BDF8] ${
              !isSignUp
                ? 'bg-[#38BDF8] text-[#0B0E14]'
                : 'text-[#8B97AB] hover:text-[#E6EDF7]'
            }`}
          >
            Sign In
          </button>
          <button
            type="button"
            onClick={() => {
              setIsSignUp(true);
              clearError();
            }}
            className={`flex-1 py-1.5 text-xs font-semibold rounded transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#38BDF8] ${
              isSignUp
                ? 'bg-[#38BDF8] text-[#0B0E14]'
                : 'text-[#8B97AB] hover:text-[#E6EDF7]'
            }`}
          >
            Create Operator Account
          </button>
        </div>

        {/* Error Banner */}
        {error && (
          <div className="mb-4 p-3 bg-[#EF4444]/10 border border-[#EF4444]/50 rounded flex items-center space-x-2 text-xs text-[#EF4444]">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {/* Auth Form */}
        <form onSubmit={handleSubmit} className="space-y-4">
          {isSignUp && (
            <div>
              <label className="block text-[11px] font-semibold text-[#8B97AB] uppercase tracking-wider mb-1.5">
                Operator Full Name
              </label>
              <div className="relative">
                <User className="w-4 h-4 text-[#8B97AB] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g. Alex Vance"
                  className="w-full bg-[#0B0E14] border border-[#1E2635] focus:border-[#38BDF8] rounded pl-9 pr-3 py-2 text-xs text-[#E6EDF7] placeholder-[#8B97AB]/60 outline-none transition-colors"
                />
              </div>
            </div>
          )}

          <div>
            <label className="block text-[11px] font-semibold text-[#8B97AB] uppercase tracking-wider mb-1.5">
              Operator Work Email
            </label>
            <div className="relative">
              <Mail className="w-4 h-4 text-[#8B97AB] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="operator@aegis.io"
                className="w-full bg-[#0B0E14] border border-[#1E2635] focus:border-[#38BDF8] rounded pl-9 pr-3 py-2 text-xs text-[#E6EDF7] placeholder-[#8B97AB]/60 outline-none transition-colors"
              />
            </div>
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-[#8B97AB] uppercase tracking-wider mb-1.5">
              Passphrase / Password
            </label>
            <div className="relative">
              <KeyRound className="w-4 h-4 text-[#8B97AB] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••••••"
                className="w-full bg-[#0B0E14] border border-[#1E2635] focus:border-[#38BDF8] rounded pl-9 pr-3 py-2 text-xs text-[#E6EDF7] placeholder-[#8B97AB]/60 outline-none transition-colors"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={isLoading}
            className="w-full py-2.5 px-4 bg-[#38BDF8] hover:bg-[#7DD3FC] text-[#0B0E14] rounded text-xs font-semibold uppercase tracking-wider transition-colors flex items-center justify-center space-x-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#38BDF8]"
          >
            {isLoading ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>AUTHENTICATING OPERATOR...</span>
              </>
            ) : (
              <>
                <span>{isSignUp ? 'CREATE ACCOUNT & ENTER' : 'AUTHENTICATE & ENTER'}</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </>
            )}
          </button>
        </form>

        {/* Security Encryption Notice */}
        <div className="mt-5 pt-4 border-t border-[#1E2635] text-center">
          <p className="text-[11px] text-[#8B97AB]">
            {isSignUp
              ? 'Account credentials are cryptographically salted & HMAC-encrypted. No passwords stored in plaintext.'
              : 'Sign in with your registered operator credentials. All actions are cryptographically signed.'}
          </p>
        </div>
      </div>

      {/* Security Footer Badges */}
      <div className="mt-8 flex flex-wrap items-center justify-center gap-6 text-[11px] text-[#8B97AB] font-mono">
        <div className="flex items-center space-x-1.5">
          <Lock className="w-3.5 h-3.5 text-[#F59E0B]" />
          <span>Authority Boundary Gate Protected</span>
        </div>
        <div className="flex items-center space-x-1.5">
          <Cpu className="w-3.5 h-3.5 text-[#38BDF8]" />
          <span>Service Baseline Diagnostics</span>
        </div>
        <div className="flex items-center space-x-1.5">
          <CheckCircle2 className="w-3.5 h-3.5 text-[#22C55E]" />
          <span>Autonomous Remediation Guardrails</span>
        </div>
      </div>
    </div>
  );
};
