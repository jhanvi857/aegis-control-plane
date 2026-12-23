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
    <div className="min-h-screen bg-[#1D1D1F] text-[#E5E7EB] flex flex-col justify-center items-center px-4 py-8 font-sans">
      {/* Brand Header */}
      <div className="mb-6 text-center">
        <div className="inline-flex items-center justify-center p-3 bg-[#232427] border border-[#33353A] rounded mb-3">
          <Shield className="w-7 h-7 text-[#3C8BCE]" />
        </div>
        <div className="flex items-center justify-center space-x-2">
          <h1 className="text-xl font-bold tracking-tight text-[#E5E7EB] uppercase">
            AEGIS CONTROL PLANE
          </h1>
          <span className="text-xs bg-[#232427] text-[#9CA3AF] border border-[#33353A] px-2 py-0.5 rounded font-mono font-semibold tracking-wide uppercase">
            SECURED
          </span>
        </div>
        <p className="text-xs text-[#9CA3AF] mt-1 max-w-md">
          Self-Healing Distributed Systems Platform. Authorized Operator Authentication Required.
        </p>
      </div>

      {/* Main Auth Card */}
      <div className="w-full max-w-md bg-[#232427] border border-[#33353A] rounded p-6 sm:p-8">
        {/* Sign In vs Sign Up Tabs */}
        <div className="flex p-1 bg-[#1D1D1F] border border-[#33353A] rounded mb-5">
          <button
            type="button"
            onClick={() => {
              setIsSignUp(false);
              clearError();
            }}
            className={`flex-1 py-1.5 text-xs font-semibold rounded transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3C8BCE] ${
              !isSignUp
                ? 'bg-[#3C8BCE] text-[#1D1D1F]'
                : 'text-[#9CA3AF] hover:text-[#E5E7EB]'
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
            className={`flex-1 py-1.5 text-xs font-semibold rounded transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3C8BCE] ${
              isSignUp
                ? 'bg-[#3C8BCE] text-[#1D1D1F]'
                : 'text-[#9CA3AF] hover:text-[#E5E7EB]'
            }`}
          >
            Create Operator Account
          </button>
        </div>

        {/* Error Banner */}
        {error && (
          <div className="mb-4 p-3 bg-[#232427] border border-[#F2495C]/50 rounded flex items-center space-x-2 text-xs text-[#F2495C]">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {/* Auth Form */}
        <form onSubmit={handleSubmit} className="space-y-4">
          {isSignUp && (
            <div>
              <label className="block text-[13px] font-semibold text-[#9CA3AF] uppercase tracking-wider mb-1.5">
                Operator Full Name
              </label>
              <div className="relative">
                <User className="w-4 h-4 text-[#9CA3AF] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g. Alex Vance"
                  className="w-full bg-[#1D1D1F] border border-[#33353A] focus:border-[#3C8BCE] rounded pl-9 pr-3 py-2 text-xs text-[#E5E7EB] placeholder-[#9CA3AF]/60 outline-none transition-colors"
                />
              </div>
            </div>
          )}

          <div>
            <label className="block text-[13px] font-semibold text-[#9CA3AF] uppercase tracking-wider mb-1.5">
              Operator Work Email
            </label>
            <div className="relative">
              <Mail className="w-4 h-4 text-[#9CA3AF] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="operator@aegis.io"
                className="w-full bg-[#1D1D1F] border border-[#33353A] focus:border-[#3C8BCE] rounded pl-9 pr-3 py-2 text-xs text-[#E5E7EB] placeholder-[#9CA3AF]/60 outline-none transition-colors"
              />
            </div>
          </div>

          <div>
            <label className="block text-[13px] font-semibold text-[#9CA3AF] uppercase tracking-wider mb-1.5">
              Passphrase / Password
            </label>
            <div className="relative">
              <KeyRound className="w-4 h-4 text-[#9CA3AF] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••••••"
                className="w-full bg-[#1D1D1F] border border-[#33353A] focus:border-[#3C8BCE] rounded pl-9 pr-3 py-2 text-xs text-[#E5E7EB] placeholder-[#9CA3AF]/60 outline-none transition-colors"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={isLoading}
            className="w-full py-2.5 px-4 bg-[#3C8BCE] hover:bg-[#4E99D9] text-[#1D1D1F] rounded text-xs font-semibold uppercase tracking-wider transition-colors flex items-center justify-center space-x-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3C8BCE]"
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
        <div className="mt-5 pt-4 border-t border-[#33353A] text-center">
          <p className="text-[13px] text-[#9CA3AF]">
            {isSignUp
              ? 'Account credentials are cryptographically salted & HMAC-encrypted. No passwords stored in plaintext.'
              : 'Sign in with your registered operator credentials. All actions are cryptographically signed.'}
          </p>
        </div>
      </div>

      {/* Security Footer Badges */}
      <div className="mt-8 flex flex-wrap items-center justify-center gap-6 text-[13px] text-[#9CA3AF] font-mono">
        <div className="flex items-center space-x-1.5">
          <Lock className="w-3.5 h-3.5 text-[#FF9830]" />
          <span>Authority Boundary Gate Protected</span>
        </div>
        <div className="flex items-center space-x-1.5">
          <Cpu className="w-3.5 h-3.5 text-[#3C8BCE]" />
          <span>Service Baseline Diagnostics</span>
        </div>
        <div className="flex items-center space-x-1.5">
          <CheckCircle2 className="w-3.5 h-3.5 text-[#73BF69]" />
          <span>Autonomous Remediation Guardrails</span>
        </div>
      </div>
    </div>
  );
};
