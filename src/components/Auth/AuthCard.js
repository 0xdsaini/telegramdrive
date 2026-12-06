import React from 'react';

/**
 * Rounded auth surface — scaffold like tweb `AuthCard.tsx`.
 */
export default function AuthCard({ className = '', header, children, inputWrapper = true }) {
  return (
    <div className={`auth-card auth-card-surface ${className}`.trim()}>
      {header}
      {inputWrapper ? <div className="auth-input-wrapper">{children}</div> : children}
    </div>
  );
}

export function AuthCardHeader({ sticker, title, subtitle }) {
  return (
    <header className="auth-card-header">
      {sticker ? <div className="auth-card-sticker">{sticker}</div> : null}
      {title ? <h1 className="auth-card-title">{title}</h1> : null}
      {subtitle ? <p className="auth-card-subtitle">{subtitle}</p> : null}
    </header>
  );
}