/**
 * Auto-generated captions (Vosk, in-browser speech recognition).
 * Label mirrors YouTube's auto-generated track name.
 */
export const AUTO_CAPTIONS_CHOICE_KEY = 'auto:en';
export const AUTO_CAPTIONS_LABEL = 'English (auto-generated)';

export const AUTO_CAPTIONS_MODEL_FILE = 'vosk-model-small-en-us-0.15.tar.gz';

/** Max cues kept per video (oldest dropped first). Roughly a few hours of speech. */
export const AUTO_CAPTIONS_MAX_CUES = 5000;

export function getAutoCaptionsModelUrl() {
  const override = process.env.REACT_APP_VOSK_MODEL_URL;
  if (override) return override;
  const base = (process.env.PUBLIC_URL || '').replace(/\/$/, '');
  return `${base}/vosk/${AUTO_CAPTIONS_MODEL_FILE}`;
}

let modelPromise = null;

/**
 * Loads the Vosk model once per page. vosk-browser caches the extracted
 * model in IndexedDB, so later page loads skip the download.
 * Failed loads are not cached so a retry can succeed.
 */
export function loadAutoCaptionsModel() {
  if (!modelPromise) {
    modelPromise = (async () => {
      const { Model } = await import('vosk-browser');
      const url = getAutoCaptionsModelUrl();
      return new Promise((resolve, reject) => {
        const model = new Model(url);
        model.on('load', (message) => {
          if (message?.result) resolve(model);
          else reject(new Error('Captions model failed to load'));
        });
        model.on('error', (message) => {
          reject(new Error(message?.error || 'Captions model failed to load'));
        });
      });
    })().catch((error) => {
      modelPromise = null;
      throw error;
    });
  }
  return modelPromise;
}

export function appendAutoCaptionCue(cues, cue) {
  const next = cues.length >= AUTO_CAPTIONS_MAX_CUES
    ? cues.slice(cues.length - AUTO_CAPTIONS_MAX_CUES + 1)
    : cues.slice();
  next.push(cue);
  return next;
}
