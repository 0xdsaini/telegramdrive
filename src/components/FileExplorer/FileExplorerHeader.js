import React, { useContext, useEffect, useRef, useState } from 'react';
import { TelegramContext } from '../../context/TelegramContext';
import { useUi } from '../UI/UiProvider';
import { FaFolder, FaChevronDown, FaSignOutAlt, FaToggleOn, FaToggleOff } from 'react-icons/fa';
import './FileExplorerHeader.css';

const FileExplorerHeader = () => {
  const {
    selectedChatName,
    isDryModeEnabled,
    setIsDryModeEnabled,
    logout,
  } = useContext(TelegramContext);
  const { confirm, toast } = useUi();
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef(null);

  useEffect(() => {
    if (!menuOpen) {
      return undefined;
    }
    const onDocClick = (e) => {
      if (menuRef.current && !menuRef.current.contains(e.target)) {
        setMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, [menuOpen]);

  const handleLogout = async () => {
    setMenuOpen(false);
    const ok = await confirm({
      title: 'Log out?',
      message:
        'You will need to sign in again to open this drive. Downloaded previews in this browser will be cleared.',
      confirmLabel: 'Log out',
      cancelLabel: 'Cancel',
      danger: true,
    });
    if (!ok) {
      return;
    }
    await logout();
    toast({ message: 'Logged out', variant: 'info' });
  };

  const handleDryModeToggle = () => {
    const next = !isDryModeEnabled;
    setIsDryModeEnabled(next);
    toast({
      message: next
        ? 'Dry Mode on — deletes update folders only'
        : 'Dry Mode off — deletes remove Telegram messages too',
      variant: 'info',
    });
  };

  return (
    <div className="file-explorer-header">
      <div className="header-left">
        <div className="app-logo">
          <img
            src={`${process.env.PUBLIC_URL}/app-logo.svg`}
            alt=""
            className="app-logo-icon"
            width={22}
            height={22}
            draggable={false}
          />
          <span className="app-logo-text">Telegram Drive</span>
        </div>
        <div className="header-account-menu" ref={menuRef}>
          <button
            type="button"
            className="group-indicator group-indicator--button"
            onClick={() => setMenuOpen((v) => !v)}
            aria-expanded={menuOpen}
            aria-haspopup="menu"
          >
            <FaFolder className="folder-icon" aria-hidden />
            <span className="group-name">{selectedChatName || 'No group selected'}</span>
            <FaChevronDown className="group-chevron" aria-hidden />
          </button>
          {menuOpen && (
            <div className="header-account-panel" role="menu">
              <div className="header-account-panel-title">Drive settings</div>
              <button
                type="button"
                role="menuitem"
                className="header-account-item"
                onClick={handleDryModeToggle}
              >
                {isDryModeEnabled ? <FaToggleOn className="dry-icon on" /> : <FaToggleOff className="dry-icon" />}
                <span>
                  Dry Mode {isDryModeEnabled ? 'on' : 'off'}
                  <small>
                    {isDryModeEnabled
                      ? 'Removes from folders only'
                      : 'Deletes in Telegram too'}
                  </small>
                </span>
              </button>
              <button
                type="button"
                role="menuitem"
                className="header-account-item header-account-item--danger"
                onClick={handleLogout}
              >
                <FaSignOutAlt aria-hidden />
                <span>Log out</span>
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default FileExplorerHeader;