/**
 * UI Definition of Done tripwires (DESIGN.md § UI Definition of Done, D-014 / DEC-017).
 *
 * Source-level tamper-evident checks for the WP rules that have a mechanical
 * signature. These are tripwires, not component tests — they catch the D-013
 * class of regression (banned iconography, forward-only flows, icon-only
 * primary CTAs, sub-floor type) without anyone having to remember the rule.
 */
import { describe, it, expect } from "vitest";
import { readFileSync, readdirSync, statSync } from "fs";
import { join, relative } from "path";

const CLIENT_SRC = join(__dirname, "..", "client", "src");

function read(rel: string): string {
  return readFileSync(join(CLIENT_SRC, rel), "utf-8");
}

function walkTsx(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walkTsx(p, out);
    else if (name.endsWith(".tsx")) out.push(p);
  }
  return out;
}

// ── T1 · WP3 (D-013): no microphone iconography until voice input ships ──
describe("WP3 — no Mic iconography on Rick surfaces or entry points", () => {
  const surfaces = [
    "components/TastingSession.tsx",
    "components/RickReviewSession.tsx",
    "components/modals/WhiskeyDetailModal.tsx",
    "components/modals/ReviewModal.tsx",
    "components/modals/TastingModeModal.tsx",
    "components/Header.tsx",
    "components/MobileNavMenu.tsx",
    ...readdirSync(join(CLIENT_SRC, "components", "rick"))
      .filter((f) => f.endsWith(".tsx"))
      .map((f) => `components/rick/${f}`),
    ...readdirSync(join(CLIENT_SRC, "components", "bottle"))
      .filter((f) => f.endsWith(".tsx"))
      .map((f) => `components/bottle/${f}`),
  ];

  it.each(surfaces)("%s does not import Mic from lucide-react", (rel) => {
    const src = read(rel);
    // Match `Mic` as an imported identifier (not MicOff, not substrings).
    const importBlocks = src.match(/import\s*\{[^}]*\}\s*from\s*["']lucide-react["']/g) ?? [];
    for (const block of importBlocks) {
      expect(block, `${rel} imports Mic — banned until voice input ships (D-013)`).not.toMatch(
        /[{,\s]Mic[,\s}]/
      );
    }
  });
});

// ── T2 · WP6/U2: guided tasting can go back a phase ──
describe("WP6 — TastingSession has per-phase Back", () => {
  const src = read("components/TastingSession.tsx");

  it("defines a back handler that decrements the phase index", () => {
    expect(src).toMatch(/const handleBack\b/);
    expect(src).toMatch(/currentPhaseIndex\s*-\s*1/);
  });

  it("renders the back affordance gated on not being the first phase", () => {
    // The footer must wire handleBack behind a currentPhaseIndex > 0 gate.
    expect(src).toMatch(/currentPhaseIndex\s*>\s*0[\s\S]{0,600}handleBack/);
  });
});

// ── T3 · WP8/U5: no icon-only primary CTA (label hidden on mobile) ──
describe("U5 — primary buttons never hide their label on mobile", () => {
  it("no default-variant <Button> hides its label with `hidden sm:inline`", () => {
    const offenders: string[] = [];
    for (const file of walkTsx(CLIENT_SRC)) {
      const src = readFileSync(file, "utf-8");
      let idx = src.indexOf("<Button");
      while (idx !== -1) {
        const block = src.slice(idx, idx + 600);
        const tagEnd = block.indexOf(">");
        const openTag = tagEnd === -1 ? block : block.slice(0, tagEnd);
        const isSecondary = /variant=["'](outline|ghost|secondary|link|destructive)["']/.test(openTag);
        // Compliant pattern: a `hidden sm:inline` full label paired with a
        // `sm:hidden` short label still shows text at every breakpoint.
        const hidesLabelOnMobile =
          block.includes("hidden sm:inline") && !block.includes("sm:hidden");
        if (!isSecondary && hidesLabelOnMobile) {
          offenders.push(relative(CLIENT_SRC, file));
        }
        idx = src.indexOf("<Button", idx + 1);
      }
    }
    expect(offenders, `icon-only primary CTA on mobile (WP8/U5): ${offenders.join(", ")}`).toEqual([]);
  });
});

// ── T4 · WP4: 12px type floor — ratchet on text-[10px]/text-[11px] ──
// Pre-existing offenders are baselined (shrink-only, same discipline as the
// framework's skill-lint waivers). New offenders — or new files — fail.
const SUB_FLOOR_BASELINE: Record<string, number> = {
  "components/ReviewDetailPage.tsx": 7,
  "components/RickReviewSession.tsx": 5,
  "components/clubs/RevealGrid.tsx": 2,
  "pages/Analytics.tsx": 8,
  "pages/Challenges.tsx": 2,
  "pages/ClubDetail.tsx": 2,
  "pages/Clubs.tsx": 1,
  "pages/CollectionCompare.tsx": 1,
  "pages/Community.tsx": 1,
  "pages/PalateExercises.tsx": 3,
  "pages/PalateMatches.tsx": 1,
};

describe("WP4 — no NEW text below the 12px floor", () => {
  it("text-[10px]/text-[11px] usage never exceeds the shrinking baseline", () => {
    const counts: Record<string, number> = {};
    for (const file of walkTsx(CLIENT_SRC)) {
      const n = (readFileSync(file, "utf-8").match(/text-\[1[01]px\]/g) ?? []).length;
      if (n > 0) counts[relative(CLIENT_SRC, file).replace(/\\/g, "/")] = n;
    }
    for (const [rel, n] of Object.entries(counts)) {
      const allowed = SUB_FLOOR_BASELINE[rel] ?? 0;
      expect(n, `${rel}: ${n} sub-12px classes (baseline ${allowed}) — WP4`).toBeLessThanOrEqual(allowed);
    }
    // Ratchet: a baseline entry that improved must be lowered here (shrink-only).
    for (const [rel, allowed] of Object.entries(SUB_FLOOR_BASELINE)) {
      const n = counts[rel] ?? 0;
      expect(n, `${rel} improved to ${n} — lower its baseline from ${allowed} (ratchet)`).toBe(allowed);
    }
  });
});

// ── T5 · WP2: exactly one gold (variant-less) CTA in the bottle modal ──
describe("WP2 — one gold CTA in WhiskeyDetailModal", () => {
  it("has exactly one variant-less <Button> (the Taste with Rick CTA)", () => {
    const src = read("components/modals/WhiskeyDetailModal.tsx");
    let count = 0;
    let idx = src.indexOf("<Button");
    while (idx !== -1) {
      const openTag = src.slice(idx, src.indexOf(">", idx));
      if (!/variant=/.test(openTag)) count++;
      idx = src.indexOf("<Button", idx + 1);
    }
    expect(count, "variant-less Buttons render gold (bg-primary) — WP2 allows one").toBe(1);
  });
});

// ── T6 · WP5: no bare h-8 touch targets left in the bottle modal ──
describe("WP5 — WhiskeyDetailModal touch targets are 44px on mobile", () => {
  it("every h-8 in the modal is the sm: desktop revert of an h-11 mobile target", () => {
    const src = read("components/modals/WhiskeyDetailModal.tsx");
    const bare = (src.match(/(?<!sm:)h-8(?![\w-])/g) ?? []).length;
    expect(bare, "bare h-8 (32px) touch target on mobile — use h-11 sm:h-8 (WP5/U12)").toBe(0);
  });
});

// ── T7 · WP12: TTS loaders stay routed through friendlyVoiceError ──
describe("WP12 — both TTS loaders map errors through friendlyVoiceError", () => {
  it.each(["components/TastingSession.tsx", "components/RickReviewSession.tsx"])(
    "%s wires both the data.error and catch paths",
    (rel) => {
      const src = read(rel);
      expect(src).toMatch(/friendlyVoiceError\(data\.error\)/);
      expect(src).toMatch(/friendlyVoiceError\(error instanceof Error/);
    }
  );
});
