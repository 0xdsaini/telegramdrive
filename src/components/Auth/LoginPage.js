import React, { useContext, useEffect, useState } from 'react';
import { TelegramContext } from '../../context/TelegramContext';
import AppLogo from '../AppLogo';
import { APP_NAME } from '../../constants/appBrand';
import './Auth.css';
import { authCopy } from './authCopy';
import { readPersistedAuthCard } from './authFlow';
import SignQRCard from './cards/SignQRCard';
import SignInCard from './cards/SignInCard';
import AuthCodeCard from './cards/AuthCodeCard';
import PasswordCard from './cards/PasswordCard';

const LoginPage = () => {
  const { isConnected, clientStatus, needsTwoFactor } = useContext(TelegramContext);
  const [card, setCard] = useState(() => readPersistedAuthCard());

  useEffect(() => {
    if (needsTwoFactor) {
      setCard('password');
    }
  }, [needsTwoFactor]);

  const renderConnecting = () => {
    const copy = authCopy.connecting;
    return (
      <div className="auth-card auth-card-surface">
        <div className="auth-card-header">
          <div className="auth-logo loading">
            <AppLogo width={64} height={64} title={APP_NAME} />
          </div>
          <h1 className="auth-card-title">{copy.title}</h1>
          <p className="auth-card-subtitle">{copy.subtitle}</p>
        </div>
        <div className="loading-spinner" />
      </div>
    );
  };

  if (clientStatus === 'connecting' || isConnected) {
    return <div className="login-page auth-flow-host">{renderConnecting()}</div>;
  }

  if (needsTwoFactor || card === 'password') {
    return (
      <div className="login-page auth-flow-host">
        <div className="auth-cards-container">
          <PasswordCard />
        </div>
      </div>
    );
  }

  const renderCard = () => {
    switch (card) {
      case 'signIn':
        return <SignInCard onNavigate={setCard} />;
      case 'authCode':
        return <AuthCodeCard onNavigate={setCard} />;
      case 'signQr':
      default:
        return <SignQRCard onNavigate={setCard} />;
    }
  };

  return (
    <div className="login-page auth-flow-host">
      <div className="auth-flow-placeholder auth-flow-placeholder-top" aria-hidden />
      <div className="auth-cards-container">
        <div key={card} className="auth-card-enter">
          {renderCard()}
        </div>
      </div>
      <div className="auth-flow-placeholder" aria-hidden />
    </div>
  );
};

export default LoginPage;