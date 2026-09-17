/**
 * WP12/U9 (D-014): map raw TTS failure text to designed, in-voice copy.
 * Raw JSON bodies, status codes, and stack text must never reach the screen.
 */
const RESTING = "Rick's voice is resting for today — read along below.";
const GENERIC = "Rick's voice didn't make it this round — read along below.";

export function friendlyVoiceError(raw: string | undefined): string {
  if (!raw) return GENERIC;
  if (/(^|\D)429(\D|$)|daily limit|rate limit|too many requests/i.test(raw)) {
    return RESTING;
  }
  return GENERIC;
}
