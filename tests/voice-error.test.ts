/**
 * WP12/U9 (D-014): TTS failures must surface as designed, in-voice copy —
 * raw JSON, status codes, or stack text never reach the screen.
 */
import { describe, it, expect } from "vitest";
import { friendlyVoiceError } from "../client/src/lib/voice-error";

describe("friendlyVoiceError", () => {
  it("maps a daily-limit 429 body to the voice-resting state", () => {
    const raw = '429: {"message":"Daily limit reached. Rick\'s voice returns tomorrow."}';
    expect(friendlyVoiceError(raw)).toBe(
      "Rick's voice is resting for today — read along below."
    );
  });

  it("maps rate-limit wording without a status code to the resting state", () => {
    expect(friendlyVoiceError("Too many requests, rate limit exceeded")).toBe(
      "Rick's voice is resting for today — read along below."
    );
  });

  it("maps any other failure to calm generic copy, never the raw message", () => {
    const raw = '500: {"stack":"TypeError: fetch failed at ..."}';
    const out = friendlyVoiceError(raw);
    expect(out).toBe("Rick's voice didn't make it this round — read along below.");
    expect(out).not.toContain("500");
    expect(out).not.toContain("{");
  });

  it("handles empty/undefined input with the generic copy", () => {
    expect(friendlyVoiceError(undefined)).toBe(
      "Rick's voice didn't make it this round — read along below."
    );
  });
});
