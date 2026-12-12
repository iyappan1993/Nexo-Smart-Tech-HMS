import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import PasswordInput from '../components/PasswordInput';
import api from '../api/axios';

const REMEMBER_KEY = 'srh_remember_username';

export default function Login() {
  const [username, setUsername] = useState(() => localStorage.getItem(REMEMBER_KEY) || '');
  const [password, setPassword] = useState('');
  const [rememberMe, setRememberMe] = useState(() => Boolean(localStorage.getItem(REMEMBER_KEY)));
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const { login } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      await login(username, password);
      if (rememberMe) {
        localStorage.setItem(REMEMBER_KEY, username);
      } else {
        localStorage.removeItem(REMEMBER_KEY);
      }
      navigate('/');
    } catch (err) {
      setError(err.response?.data?.message || 'Login failed');
    } finally {
      setLoading(false);
    }
  };

  // Forgot password: null = normal login, 'request' = enter username, 'reset' = enter code + new password
  const [fpStep, setFpStep] = useState(null);
  const [fpOtp, setFpOtp] = useState('');
  const [fpPassword, setFpPassword] = useState('');
  const [fpConfirm, setFpConfirm] = useState('');
  const [fpInfo, setFpInfo] = useState('');

  const handleForgotPassword = () => {
    setError('');
    setFpInfo('');
    setFpStep('request');
  };

  const backToLogin = () => {
    setFpStep(null);
    setFpOtp('');
    setFpPassword('');
    setFpConfirm('');
    setFpInfo('');
    setError('');
  };

  const requestCode = async (e) => {
    e?.preventDefault();
    setError('');
    setLoading(true);
    try {
      const { data } = await api.post('/auth/forgot-password', { username });
      setFpInfo(data.message);
      setFpStep('reset');
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to send verification code');
    } finally {
      setLoading(false);
    }
  };

  const submitReset = async (e) => {
    e.preventDefault();
    setError('');
    if (fpPassword !== fpConfirm) {
      setError('Passwords do not match');
      return;
    }
    setLoading(true);
    try {
      await api.post('/auth/reset-password', { username, otp: fpOtp, newPassword: fpPassword });
      toast('Password reset successfully. Please log in.');
      setPassword('');
      backToLogin();
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to reset password');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="login-split">
      <div className="login-side-panel">
        <img className="login-side-logo" src="/logo.svg" alt="Nexo Smart Tech" />
        <div className="login-side-subtitle">Personal &amp; Caring</div>
        <div className="login-side-tagline">The Hospital Management Specialist</div>
      </div>

      <div className="login-main-panel">
        {fpStep && (
          <form className="login-form-card" onSubmit={fpStep === 'request' ? requestCode : submitReset}>
            <h1>Forgot Password</h1>
            {error && <div className="alert-error">{error}</div>}

            {fpStep === 'request' ? (
              <>
                <p style={{ fontSize: 13, color: '#6b7280', margin: '0 0 4px' }}>
                  Enter your username or email and we'll send a verification code to your registered email.
                </p>
                <input
                  className="login-field-gray"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="Enter username or email"
                  required
                />
                <button className="login-btn-full" type="submit" disabled={loading}>
                  {loading ? 'Sending...' : 'Send Code'}
                </button>
              </>
            ) : (
              <>
                {fpInfo && <p style={{ fontSize: 13, color: '#6b7280', margin: '0 0 4px' }}>{fpInfo}</p>}
                <input
                  className="login-field-gray"
                  value={fpOtp}
                  onChange={(e) => setFpOtp(e.target.value.replace(/\D/g, '').slice(0, 6))}
                  placeholder="Enter 6-digit code"
                  inputMode="numeric"
                  required
                />
                <PasswordInput
                  className="login-field-gray"
                  value={fpPassword}
                  onChange={(e) => setFpPassword(e.target.value)}
                  placeholder="New Password"
                  minLength={6}
                  required
                />
                <PasswordInput
                  className="login-field-gray"
                  value={fpConfirm}
                  onChange={(e) => setFpConfirm(e.target.value)}
                  placeholder="Confirm New Password"
                  required
                />
                <button className="login-btn-full" type="submit" disabled={loading}>
                  {loading ? 'Resetting...' : 'Reset Password'}
                </button>
                <button type="button" className="login-forgot" onClick={requestCode} disabled={loading} style={{ alignSelf: 'center' }}>
                  Resend code
                </button>
              </>
            )}
            <button type="button" className="login-forgot" onClick={backToLogin} style={{ alignSelf: 'center' }}>
              Back to Log In
            </button>
          </form>
        )}

        {!fpStep && (
        <form className="login-form-card" onSubmit={handleSubmit}>
          <h1>Log In</h1>

          {error && <div className="alert-error">{error}</div>}

          <input
            className="login-field-gray"
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            placeholder="Enter username or email"
            required
          />

          <PasswordInput
            className="login-field-gray"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="Enter Password"
            required
          />

          <div className="login-row-between">
            <label className="login-remember">
              <input type="checkbox" checked={rememberMe} onChange={(e) => setRememberMe(e.target.checked)} />
              Remember Me
            </label>
            <button type="button" className="login-forgot" onClick={handleForgotPassword}>
              Forgot Password?
            </button>
          </div>

          <button className="login-btn-full" type="submit" disabled={loading}>
            {loading ? 'Signing in...' : 'Login'}
          </button>

        </form>
        )}

        <div className="login-footer">Nexo Smart Tech Billing Module</div>
      </div>
    </div>
  );
}
