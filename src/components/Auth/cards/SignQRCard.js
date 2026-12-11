import React, { useContext, useEffect, useRef, useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import { TelegramContext } from '../../../context/TelegramContext';
import AuthCard, { AuthCardHeader } from '../AuthCard';
import { authCopy } from '../authCopy';
import { persistAuthCard } from '../authFlow';
import { beginQrLogin, cancelQrLogin } from '../../../mtproto/gramAuth';
import { isTvMode } from '../../../utils/tvMode';
import AppLogo from '../../AppLogo';
import { APP_NAME } from '../../../constants/appBrand';

const QR_SIZE = 240;
const QR_SIZE_TV = 320;

export default function SignQRCard({ onNavigate }) {
  const { telegramClient, clientStatus, qrLoginLink } = useContext(TelegramContext);
  const [error, setError] = useState(null);
  const effectGenRef = useRef(0);

  useEffect(() => {
    persistAuthCard('signQr');
    const generation = ++effectGenRef.current;
    let disposed = false;

    const start = () => {
      if (!telegramClient || clientStatus !== 'signed_out' || disposed) {
        return;
      }
      setError(null);
      beginQrLogin(telegramClient).catch((err) => {
        if (!disposed && effectGenRef.current === generation) {
          console.error('SignQRCard:', err);
          setError(err.message || 'Could not start QR login');
        }
      });
    };

    start();

    return () => {
      disposed = true;
      const gen = generation;
      queueMicrotask(() => {
        if (effectGenRef.current !== gen) {
          return;
        }
        cancelQrLogin(telegramClient);
      });
    };
  }, [telegramClient, clientStatus]);

  const goToPhone = () => {
    cancelQrLogin(telegramClient);
    persistAuthCard('signIn');
    onNavigate('signIn');
  };

  const copy = authCopy.signQr;

  return (
    <AuthCard className="page-sign-qr" inputWrapper={false}>
      <AuthCardHeader
        sticker={
          <AppLogo width={isTvMode() ? 96 : 72} height={isTvMode() ? 96 : 72} title={APP_NAME} />
        }
        title={copy.title}
        subtitle={copy.subtitle}
      />
      <div className="auth-qr-container">
        <div className={`auth-qr-block${qrLoginLink ? ' auth-qr-block--ready' : ''}`}>
          {qrLoginLink ? (
            <QRCodeSVG
              value={qrLoginLink}
              size={isTvMode() ? QR_SIZE_TV : QR_SIZE}
              level="M"
              className="auth-qr-image"
            />
          ) : (
            <div className="auth-qr-placeholder" aria-hidden>
              <div className="loading-spinner" />
            </div>
          )}
        </div>
      </div>
      <ol className="auth-qr-description">
        {copy.help.map((line, idx) => (
          <li key={line} className="auth-qr-description-item">
            <span className="auth-qr-description-marker" aria-hidden>
              {idx + 1}
            </span>
            <span>{line}</span>
          </li>
        ))}
      </ol>
      {!isTvMode() && (
        <div className="auth-input-wrapper auth-input-wrapper--qr-actions">
          <button type="button" className="auth-button auth-button-secondary" onClick={goToPhone}>
            {copy.cancel}
          </button>
        </div>
      )}
      {error ? <div className="auth-error">{error}</div> : null}
    </AuthCard>
  );
}