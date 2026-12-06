import React, { useContext, useState } from 'react';
import { FaArrowRight } from 'react-icons/fa';
import { TelegramContext } from '../../../context/TelegramContext';
import AuthCard, { AuthCardHeader } from '../AuthCard';
import { authCopy } from '../authCopy';
import { persistAuthCard } from '../authFlow';

export default function AuthCodeCard({ onNavigate }) {
  const { telegramClient } = useContext(TelegramContext);
  const [verificationCode, setVerificationCode] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState(null);

  const submitCode = async (codeToSend) => {
    setError(null);
    setIsLoading(true);
    try {
      if (!telegramClient) {
        throw new Error('Telegram client not initialized');
      }
      await new Promise((resolve) => setTimeout(resolve, 500));
      await telegramClient.send({
        '@type': 'checkAuthenticationCode',
        code: codeToSend,
      });
    } catch (err) {
      console.error('AuthCodeCard:', err);
      setError(err.message || 'Failed to verify code');
    } finally {
      setIsLoading(false);
    }
  };

  const handleChange = (e) => {
    const code = e.target.value;
    setVerificationCode(code);
    if (code.length === 5 && !isLoading) {
      setTimeout(() => submitCode(code), 400);
    }
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    submitCode(verificationCode);
  };

  const copy = authCopy.authCode;

  return (
    <AuthCard className="page-auth-code">
      <AuthCardHeader title={copy.title} subtitle={copy.subtitle} />
      <form onSubmit={handleSubmit}>
        <div className="input-group input-group--centered">
          <input
            type="text"
            inputMode="numeric"
            autoComplete="one-time-code"
            value={verificationCode}
            onChange={handleChange}
            placeholder="Code"
            required
            autoFocus
          />
        </div>
        <button
          type="submit"
          className="auth-button"
          disabled={!verificationCode.trim() || isLoading}
        >
          {isLoading ? 'Please wait…' : copy.verify}
          {!isLoading && <FaArrowRight className="button-icon" />}
        </button>
        <button
          type="button"
          className="auth-link-button auth-card-link"
          onClick={() => {
            persistAuthCard('signIn');
            onNavigate('signIn');
          }}
        >
          Wrong number?
        </button>
      </form>
      {error ? <div className="auth-error">{error}</div> : null}
    </AuthCard>
  );
}