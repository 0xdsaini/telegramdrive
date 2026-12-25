import React, { useEffect, useRef, useState } from 'react';
import { FaUpload, FaFolderPlus, FaLink, FaFile, FaChevronDown } from 'react-icons/fa';
import './UploadMenu.css';

/**
 * Single "Upload" dropdown that replaces the separate Upload Files,
 * Upload Folder and Upload URL buttons.
 */
const UploadMenu = ({ uploading, onUploadFiles, onUploadFolder, onUploadUrl }) => {
  const [open, setOpen] = useState(false);
  const rootRef = useRef(null);

  useEffect(() => {
    if (!open) return undefined;
    const close = (e) => {
      if (rootRef.current && !rootRef.current.contains(e.target)) {
        setOpen(false);
      }
    };
    const onKey = (e) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', close);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', close);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const choose = (action) => (e) => {
    e.stopPropagation();
    setOpen(false);
    action();
  };

  return (
    <div className="upload-menu" ref={rootRef}>
      <button
        type="button"
        className="upload-button upload-menu-trigger"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={(e) => {
          e.stopPropagation();
          setOpen((v) => !v);
        }}
      >
        <FaUpload /> Upload <FaChevronDown className="upload-menu-caret" aria-hidden />
      </button>

      {open && (
        <div className="upload-menu-panel" role="menu">
          <button
            type="button"
            role="menuitem"
            className="upload-menu-item"
            onClick={choose(onUploadFiles)}
          >
            <FaFile aria-hidden /> Upload Files
          </button>
          <button
            type="button"
            role="menuitem"
            className="upload-menu-item"
            onClick={choose(onUploadFolder)}
            disabled={uploading}
          >
            <FaFolderPlus aria-hidden /> Upload Folder
          </button>
          <button
            type="button"
            role="menuitem"
            className="upload-menu-item"
            onClick={choose(onUploadUrl)}
            disabled={uploading}
          >
            <FaLink aria-hidden /> Upload URL
          </button>
        </div>
      )}
    </div>
  );
};

export default UploadMenu;
