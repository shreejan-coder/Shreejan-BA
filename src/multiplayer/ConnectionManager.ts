const NICKNAME_STORAGE_KEY = 'drift_race_nepal_mp_nickname_v1';
const LEGACY_ADVANCED_TRANSPORT_KEY = 'drift_race_nepal_mp_advanced_transport_v1';

// Clear any legacy WebSocket override so every client stays on Firebase Realtime Database.
if (typeof window !== 'undefined') {
  try {
    window.localStorage.removeItem(LEGACY_ADVANCED_TRANSPORT_KEY);
  } catch {
    // ignore storage errors
  }
}

export function loadSavedNickname(): string {
  if (typeof window === 'undefined') return 'Driver';
  try {
    const raw = window.localStorage.getItem(NICKNAME_STORAGE_KEY);
    if (raw && raw.trim().length >= 2) return raw.trim().slice(0, 18);
  } catch {
    // ignore storage errors
  }
  return `Driver_${Math.floor(100 + Math.random() * 899)}`;
}

export function saveNicknameLocally(name: string): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(NICKNAME_STORAGE_KEY, name.trim().slice(0, 18));
  } catch {
    // ignore storage errors
  }
}
