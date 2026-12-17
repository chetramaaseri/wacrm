// ============================================================
// Notification sound — a short "ding" for new inbound messages.
//
// Device-scoped opt-in (localStorage), independent of the desktop
// "browser notifications" grant: a user can want an audible cue without
// OS notifications, or vice versa. The hook in
// src/hooks/use-browser-notifications.ts plays `playNotificationSound()`
// on qualifying `messages` INSERTs (same decision as the desktop alert).
//
// The sound is synthesised with the Web Audio API — a two-note chime —
// so there is no binary audio asset to ship or cache. Browsers suspend
// an AudioContext created before any user gesture; we resume it lazily,
// and the settings toggle plays a sound on enable (a gesture) so the
// context is unlocked for the realtime-triggered plays that follow.
// ============================================================

/** localStorage key for the device-scoped opt-in. */
export const MESSAGE_SOUND_STORAGE_KEY = 'wacrm:message-sound';

/** Same-tab change signal (storage events only fire in other tabs). */
export const MESSAGE_SOUND_CHANGE_EVENT = 'wacrm:message-sound-change';

/** Device-scoped opt-in. Defaults to off; a bad/absent value reads as off. */
export function readMessageSoundPref(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.localStorage.getItem(MESSAGE_SOUND_STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

export function writeMessageSoundPref(enabled: boolean): void {
  if (typeof window === 'undefined') return;
  try {
    if (enabled) {
      window.localStorage.setItem(MESSAGE_SOUND_STORAGE_KEY, '1');
    } else {
      window.localStorage.removeItem(MESSAGE_SOUND_STORAGE_KEY);
    }
  } catch {
    // Best-effort; the toggle still applies for this page's lifetime.
  }
  window.dispatchEvent(new Event(MESSAGE_SOUND_CHANGE_EVENT));
}

/** Subscribe to preference changes from this tab and others. */
export function subscribeMessageSoundPref(onChange: () => void): () => void {
  if (typeof window === 'undefined') return () => {};
  const onStorage = (e: StorageEvent) => {
    if (e.key === null || e.key === MESSAGE_SOUND_STORAGE_KEY) onChange();
  };
  window.addEventListener(MESSAGE_SOUND_CHANGE_EVENT, onChange);
  window.addEventListener('storage', onStorage);
  return () => {
    window.removeEventListener(MESSAGE_SOUND_CHANGE_EVENT, onChange);
    window.removeEventListener('storage', onStorage);
  };
}

// ---------------------------------------------------------------------
// Playback (browser-only).
// ---------------------------------------------------------------------

type WebkitWindow = Window & { webkitAudioContext?: typeof AudioContext };

let sharedCtx: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const Ctor =
    window.AudioContext || (window as WebkitWindow).webkitAudioContext;
  if (!Ctor) return null;
  sharedCtx ??= new Ctor();
  return sharedCtx;
}

/**
 * Play a short two-note chime (A5 → D6). No-op when Web Audio is
 * unavailable. Safe to call from a realtime callback; the AudioContext
 * is resumed if the browser suspended it.
 */
export function playNotificationSound(): void {
  const ctx = getAudioContext();
  if (!ctx) return;
  if (ctx.state === 'suspended') void ctx.resume();

  const now = ctx.currentTime;
  const notes = [
    { freq: 880, at: 0 }, // A5
    { freq: 1174.66, at: 0.12 }, // D6
  ];

  for (const { freq, at } of notes) {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.value = freq;

    const start = now + at;
    // Quick attack, gentle exponential decay — a soft "ding", not a beep.
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(0.18, start + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.28);

    osc.connect(gain).connect(ctx.destination);
    osc.start(start);
    osc.stop(start + 0.3);
  }
}
