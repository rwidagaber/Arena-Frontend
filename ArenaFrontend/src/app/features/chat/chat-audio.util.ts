/** Pure helpers for the voice-note recorder/player; no component state. */

/** Pick a container/codec this browser can actually record (Chrome/Firefox: webm, Safari: mp4). */
export function pickSupportedRecorderMime(): string {
  const supported = (window as { MediaRecorder?: { isTypeSupported?(t: string): boolean } }).MediaRecorder
    ?.isTypeSupported;
  if (typeof supported !== 'function') {
    return '';
  }
  const candidates = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg;codecs=opus'];
  return candidates.find((type) => supported(type)) ?? '';
}

export function extensionForMime(mimeType: string): string {
  if (mimeType.includes('mp4') || mimeType.includes('mpeg')) {
    return 'mp4';
  }
  if (mimeType.includes('ogg')) {
    return 'ogg';
  }
  return 'webm';
}

export function formatClipDuration(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds || 0));
  const minutes = Math.floor(safe / 60);
  const seconds = safe % 60;
  return `${minutes}:${seconds.toString().padStart(2, '0')}`;
}
