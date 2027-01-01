import React, { useState } from 'react';
import { useAuth } from '../context/AuthContext';
import {
  X,
  Lock,
  Mail,
  User,
  Key,
  Eye,
  EyeOff,
  AlertCircle,
} from 'lucide-react';

export const AuthModal = ({
  isOpen,
  onClose,
  initialMode = 'login',
  onSuccess,
}) => {
  const [mode, setMode] = useState(initialMode); // 'login' or 'register'
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [passwordConfirm, setPasswordConfirm] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState(null);
  const [submitting, setSubmitting] = useState(false);

  const { login, register } = useAuth();

  if (!isOpen) return null;

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);

    try {
      if (mode === 'login') {
        await login(username, password);
        onSuccess(`Welcome back, ${username}! Signed in successfully.`);
      } else {
        if (password !== passwordConfirm) {
          setError('Passwords do not match.');
          setSubmitting(false);
          return;
        }
        await register(username, email, password, passwordConfirm);
        onSuccess(`Customer account created! Welcome to FolioVerse, ${username}.`);
      }
      onClose();
    } catch (err) {
      if (err.response?.data) {
        const data = err.response.data;
        if (typeof data === 'string') {
          setError(data);
        } else if (data.non_field_errors) {
          setError(data.non_field_errors.join(' '));
        } else if (typeof data === 'object') {
          const msgs = Object.entries(data)
            .map(([field, errList]) => `${field}: ${Array.isArray(errList) ? errList.join(' ') : errList}`)
            .join(' | ');
          setError(msgs);
        } else {
          setError('An unexpected error occurred during authentication.');
        }
      } else {
        setError('Network error. Please make sure the backend server is reachable.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-950/85 backdrop-blur-md animate-in fade-in duration-200">
      <div className="relative w-full max-w-md bg-white border border-[#dddddd] rounded-lg p-5 sm:p-8 shadow-2xl overflow-hidden max-h-[94vh] flex flex-col">
        {/* Close Button */}
        <button
          onClick={onClose}
          className="absolute top-4 right-4 text-[#595959] hover:text-[#111111] p-1.5 rounded-sm hover:bg-[#fff5ef] transition-colors z-10"
          aria-label="Close authentication modal"
        >
          <X className="w-5 h-5" />
        </button>

        <div className="overflow-y-auto pr-1 flex-1 space-y-5">
          {/* Sign In / Create Customer Account Tabs */}
          <div className="flex items-center gap-1.5 p-1 bg-[#f5f5f5] rounded-md border border-[#e5e5e5] mt-2">
            <button
              type="button"
              onClick={() => {
                setMode('login');
                setError(null);
              }}
              className={`flex-1 py-2 text-xs font-bold rounded-sm transition-colors ${
                mode === 'login'
                  ? 'btn-orange-cta shadow-2xs'
                  : 'text-[#444444] hover:text-[#111111]'
              }`}
            >
              Sign In
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('register');
                setError(null);
              }}
              className={`flex-1 py-2 text-xs font-bold rounded-sm transition-colors ${
                mode === 'register'
                  ? 'btn-orange-cta shadow-2xs'
                  : 'text-[#444444] hover:text-[#111111]'
              }`}
            >
              Create Account
            </button>
          </div>

          {/* Header Title */}
          <div className="text-center">
            <h2 className="font-serif text-xl sm:text-2xl font-bold text-[#111111]">
              {mode === 'login' ? 'Sign In to FolioVerse' : 'Create Customer Account'}
            </h2>
            <p className="text-xs text-[#595959] mt-1">
              {mode === 'login'
                ? 'Access your account, track orders, or manage store operations'
                : 'Register to save orders, track deliveries, and enjoy fast checkout'}
            </p>
          </div>

          {/* Error notification */}
          {error && (
            <div className="p-3 rounded-md bg-[#fdf4f5] border border-[#e8a8b2] text-[#9f1239] text-xs flex items-start gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 text-[#be123c] mt-0.5" />
              <span className="leading-relaxed">{error}</span>
            </div>
          )}

          {/* Form */}
          <form onSubmit={handleSubmit} className="space-y-3.5">
            <div>
              <label className="block text-xs font-semibold text-[#333333] mb-1">Username</label>
              <div className="relative">
                <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-[#595959]">
                  <User className="w-4 h-4" />
                </div>
                <input
                  type="text"
                  required
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="Enter username"
                  autoComplete="username"
                  className="w-full pl-10 pr-3.5 py-2.5 bg-white border border-[#dddddd] rounded-sm text-xs sm:text-sm text-[#1e1e1e] focus:outline-none focus:border-[#b93f0a] transition-all"
                />
              </div>
            </div>

            {mode === 'register' && (
              <div>
                <label className="block text-xs font-semibold text-[#333333] mb-1">Email Address</label>
                <div className="relative">
                  <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-[#595959]">
                    <Mail className="w-4 h-4" />
                  </div>
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="name@example.com"
                    autoComplete="email"
                    className="w-full pl-10 pr-3.5 py-2.5 bg-white border border-[#dddddd] rounded-sm text-xs sm:text-sm text-[#1e1e1e] focus:outline-none focus:border-[#b93f0a] transition-all"
                  />
                </div>
              </div>
            )}

            <div>
              <label className="block text-xs font-semibold text-[#333333] mb-1">Password</label>
              <div className="relative">
                <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-[#595959]">
                  <Lock className="w-4 h-4" />
                </div>
                <input
                  type={showPassword ? 'text' : 'password'}
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                  className="w-full pl-10 pr-10 py-2.5 bg-white border border-[#dddddd] rounded-sm text-xs sm:text-sm text-[#1e1e1e] focus:outline-none focus:border-[#b93f0a] transition-all"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  className="absolute inset-y-0 right-0 pr-3 flex items-center text-[#595959] hover:text-[#111111]"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            {mode === 'register' && (
              <div>
                <label className="block text-xs font-semibold text-[#333333] mb-1">Confirm Password</label>
                <div className="relative">
                  <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-[#595959]">
                    <Key className="w-4 h-4" />
                  </div>
                  <input
                    type={showPassword ? 'text' : 'password'}
                    required
                    value={passwordConfirm}
                    onChange={(e) => setPasswordConfirm(e.target.value)}
                    placeholder="••••••••"
                    autoComplete="new-password"
                    className="w-full pl-10 pr-3.5 py-2.5 bg-white border border-[#dddddd] rounded-sm text-xs sm:text-sm text-[#1e1e1e] focus:outline-none focus:border-[#b93f0a] transition-all"
                  />
                </div>
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="btn-orange-cta w-full mt-2 py-3 px-4 text-xs sm:text-sm font-bold rounded-sm shadow-xs transition-colors disabled:opacity-50"
            >
              {submitting
                ? 'Processing...'
                : mode === 'login'
                ? 'Sign In'
                : 'Create Customer Account'}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
};
