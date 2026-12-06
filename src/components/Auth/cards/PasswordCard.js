import React, { useContext, useEffect, useState } from 'react';
import { FaArrowRight } from 'react-icons/fa';
import { TelegramContext } from '../../../context/TelegramContext';
import AuthCard, { AuthCardHeader } from '../AuthCard';
import { authCopy } from '../authCopy';
import { persistAuthCard } from '../authFlow';
import { submitQrPassword } from '../../../mtproto/gramAuth';

export default function PasswordCard() {
  const { telegramClient, passwordHint, needsTwoFactor } = useContext(TelegramContext);
  const [password, setPassword] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState(null);

  useEffect(() => {
    if (needsTwoFactor) {
      persistAuthCard('password');
    }
  }, [needsTwoFactor]);

  const onSubmit = async (e) => {
    e.preventDefault();
    setError(null);
    setIsLoading(true);
    try {
      if (!telegramClient) {
        throw new Error('Telegram client not initialized');
      }
      await submitQrPassword(telegramClient, password);
    } catch (err) {
      console.error('PasswordCard:', err);
      setError(err.message || 'Incorrect password');
    } finally {
      setIsLoading(false);
    }
  };

  const copy = authCopy.password;
  const subtitle = passwordHint ? `${copy.subtitle} Hint: ${passwordHint}` : copy.subtitle;

  return (
    <AuthCard className="page-password">
      <AuthCardHeader title={copy.title} subtitle={subtitle} />
      <form onSubmit={onSubmit}>
        <div className="input-group input-group--centered">
          <input
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="Password"
            required
            autoFocus
            autoComplete="current-password"
          />
        </div>
        <button type="submit" className="auth-button" disabled={!password.trim() || isLoading}>
          {isLoading ? 'Please wait…' : copy.continue}
          {!isLoading && <FaArrowRight className="button-icon" />}
        </button>
      </form>
      {error ? <div className="auth-error">{error}</div> : null}
    </AuthCard>
  );
}