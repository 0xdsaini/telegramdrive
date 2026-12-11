import React, { useContext, useEffect, useState } from 'react';
import { FaPhone, FaArrowRight } from 'react-icons/fa';
import { TelegramContext } from '../../../context/TelegramContext';
import AuthCard, { AuthCardHeader } from '../AuthCard';
import { authCopy } from '../authCopy';
import { persistAuthCard } from '../authFlow';
import { cancelQrLogin } from '../../../mtproto/gramAuth';
import AppLogo from '../../AppLogo';
import { APP_NAME } from '../../../constants/appBrand';

export default function SignInCard({ onNavigate }) {
  const { telegramClient } = useContext(TelegramContext);
  const [phoneNumber, setPhoneNumber] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState(null);

  useEffect(() => {
    persistAuthCard('signIn');
    if (telegramClient) {
      cancelQrLogin(telegramClient);
    }
  }, [telegramClient]);

  const onSubmit = async (e) => {
    e.preventDefault();
    setError(null);
    setIsLoading(true);
    try {
      if (!telegramClient) {
        throw new Error('Telegram client not initialized');
      }
      const formattedPhone = phoneNumber.startsWith('+') ? phoneNumber : `+${phoneNumber}`;
      await telegramClient.send({
        '@type': 'setAuthenticationPhoneNumber',
        phone_number: formattedPhone,
        settings: {
          '@type': 'phoneNumberAuthenticationSettings',
          allow_flash_call: false,
          allow_missed_call: false,
          is_current_phone_number: true,
          allow_sms_retriever_api: false,
        },
      });
      persistAuthCard('authCode');
      onNavigate('authCode');
    } catch (err) {
      console.error('SignInCard:', err);
      setError(err.message || 'Failed to send phone number');
    } finally {
      setIsLoading(false);
    }
  };

  const copy = authCopy.signIn;

  return (
    <AuthCard className="page-sign-in">
      <AuthCardHeader
        sticker={
          <AppLogo width={120} height={120} className="auth-logo-svg" title={APP_NAME} />
        }
        title={copy.title}
        subtitle={copy.subtitle}
      />
      <form onSubmit={onSubmit}>
        <div className="input-group">
          <FaPhone className="input-icon" />
          <input
            type="tel"
            value={phoneNumber}
            onChange={(e) => setPhoneNumber(e.target.value)}
            placeholder="+1 234 567 8900"
            required
            autoFocus
          />
        </div>
        <button type="submit" className="auth-button" disabled={!phoneNumber.trim() || isLoading}>
          {isLoading ? 'Please wait…' : copy.next}
          {!isLoading && <FaArrowRight className="button-icon" />}
        </button>
        <button
          type="button"
          className="auth-button auth-button-secondary"
          onClick={() => {
            persistAuthCard('signQr');
            onNavigate('signQr');
          }}
        >
          {copy.qrLink}
        </button>
      </form>
      {error ? <div className="auth-error">{error}</div> : null}
    </AuthCard>
  );
}