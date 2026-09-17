# DECISIONS.md - MyWhiskeyPedia

> Architectural and feature decision log. Records what was decided and why.
> Agents: check here before re-investigating previously resolved questions.

---

## Pre-Agent Decisions (Historical Context)

These decisions were made before the agent system was deployed. They are documented here so agents have context.

### D-000: Tech Stack Selection
- **Decision:** React 18 + TypeScript + Vite / Express.js / PostgreSQL (Neon serverless) + Drizzle ORM / wouter (routing) / Passport + express-session (auth)
- **Context:** Originally built on Replit with vanilla setup; `.replit` autoscale config still present in repo. Neon serverless for PostgreSQL hosting. wouter chosen over React Router for lightweight SPA routing. Dual auth: local (Passport/bcrypt) + Google OAuth via separate module.
- **Rationale:** Familiar stack with strong TypeScript support. Drizzle chosen for type-safe queries. Schema managed via `drizzle-kit push` (push-based, not migration files). Neon serverless for free tier and branching. wouter for minimal bundle impact.
- **Reconciliation note (2026-06-07):** Original entry omitted Neon, wouter, dual auth mode, ElevenLabs, and Resend. Updated to reflect verified codebase state.

### D-001: Black and Gold Design System
- **Decision:** Near-black backgrounds (#0A0A0A) with sparse gold accents (#D4A44C)
- **Context:** Inspired by premium whiskey brands (Glenfiddich, The Macallan)
- **Rationale:** Gold used as a precious element only for stars, CTAs, active states. Restraint creates more impact than widespread use.

### D-002: Mobile-First Redesign
- **Decision:** Bottom tab navigation with ProfileMenu for secondary features
- **Context:** Transitioned from desktop-first layouts. Inspired by Drammer and Untappd.
- **Rationale:** Primary features in bottom nav, secondary features (Dashboard, Flights, Blind Tastings) accessible via ProfileMenu to keep navigation clean.

### D-003: Community Features MVP Approach
- **Decision:** Start with crowd-sourced store monitoring via @MyWhiskeyPedia Instagram account
- **Context:** Direct scraping violates platform TOS. Official APIs require store cooperation.
- **Rationale:** Monitor our own Instagram feed via Graph API (no TOS issues). Users submit store handles. Transition to direct store posting as stores onboard.

### D-004: Freemium Monetization Model
- **Decision:** Three tiers (Free / Collector / Connoisseur) with Stripe integration
- **Context:** Need sustainable revenue to support platform growth
- **Rationale:** Feature gating on store follows, wishlist size, club membership, notification priority. Free tier drives adoption, paid tiers unlock power features.

---

## Agent Decisions

_Decisions made during agent-driven development will be logged below._

### D-005: Phase 4 Social Layer — Palate Matching Algorithm
- **Decision:** Cosine similarity on scoring tendencies vector (nose, mouthfeel, taste, finish, value, overall) from existing `getPalateProfile()` + shared flavor tag analysis
- **Context:** Need to match users by taste preferences for the Social Layer
- **Rationale:** Leverages existing palate profile data structure (line 1252 storage.ts). Cosine similarity handles magnitude differences (generous vs critical scorers). Combined with shared flavor tags for human-readable matching explanation. No new tables needed — computed on demand.

### D-006: Phase 4 Social Layer — Activity Feed Architecture
- **Decision:** Dedicated `activities` table with event logging, not computed from source tables
- **Context:** Could either query source tables (follows, whiskeys, reviews) or log events to a dedicated table
- **Rationale:** Dedicated table is faster to query (single table scan), supports types that don't map to existing tables (trade events), and allows future features like read markers. Activity logging is fire-and-forget (`.catch(() => {})`) to avoid slowing down primary operations.

### D-007: Phase 4 Social Layer — Trade Listings Design
- **Decision:** Simple trade board model with status workflow (available → pending → completed/withdrawn)
- **Context:** Could build full negotiation/messaging system or keep it simple
- **Rationale:** MVP approach — list bottles for trade with "seeking" description, no in-app negotiation. Users contact through profiles. Keeps complexity low. Can add messaging/offers in future iteration.

### D-008: Phase 5 Palate Development — XP & Level System
- **Decision:** 10-level progression system (0–5500 XP) with named titles (Newcomer → Legend)
- **Context:** Needed gamification for palate training engagement
- **Rationale:** XP awarded for reviews (25 XP), challenge completion (50-300 XP by difficulty), exercise completion (30 XP), and streak milestones (50 XP at 7 days, 200 XP at 30 days). Levels stored in user_progress table per user. getLevelForXP() utility in shared/schema.ts for consistent level calculation across frontend and backend.

### D-009: Phase 5 Palate Development — AI Exercise Generation
- **Decision:** Extend rick-service.ts with generatePalateExercise() function using Claude API
- **Context:** Needed personalized palate training exercises based on user's profile gaps
- **Rationale:** Reuses existing Rick House Claude API integration pattern (same model, similar prompt structure). Analyzes user's palate profile (scoring tendencies, top flavors, preferred types) to generate targeted exercises. 4 exercise types: nose_training, blind_comparison, flavor_isolation, palate_calibration. Exercises stored in palate_exercises table. Rate-limited via existing aiRateLimiter.

### D-010: Phase 5 Palate Development — Challenge System Design
- **Decision:** Pre-seeded challenge catalog with 5 challenge types and user enrollment model
- **Context:** Could do dynamic challenge generation or fixed catalog
- **Rationale:** Fixed catalog with seedDefaultChallenges() for predictable content. 5 types: review_streak (consistency), flavor_hunt (identification), explore_type (diversity), blind_identify (skill), community_challenge (social). User joins challenges via user_challenges table tracking progress/status. Challenges can be recurring (re-enrollable after completion). Auto-completes and awards XP when progress >= goalCount.

### D-011: DESIGN.md v2.0 — Formalized Design System
- **Decision:** Create DESIGN.md v2.0 at project root as the authoritative design system document, synced to actual codebase HSL custom properties
- **Context:** Existing DESIGN.md v1.0 had hardcoded hex values that drifted from the actual CSS custom property system. No Rick House design language documented. Stitch MCP integration requires a formal DESIGN.md per STITCH_CONTEXT.md workflow.
- **Rationale:** DESIGN.md is the durable artifact that survives even if tools change. Synced all color values to the actual HSL system in `index.css`. Added Rick House sub-design language (atmosphere glow, FAB glow, completion animations, voice/tone). Added Gold Rule as explicit design law with allowed/forbidden lists and opacity scale. Supersedes legacy DESIGN_SYSTEM.md and DESIGN_SYSTEM_V2.md.

### D-013: Rick Session Surface Redesign — Triage Decisions for the RICK-UX Figma Batch
- **Decision (Storm, 2026-07-22):** (1) RICK-UX-03 is bridge-only — the post-tasting review bridge gets designed; the 7-step ReviewModal composer rework is explicitly out of batch scope. (2) Tasting sessions PROMPT a skippable re-score at completion ("Palates evolve — update your 4.3?") rather than staying score-free; the re-score feeds the bridge's pre-seeded review. (3) The completion card is shareable — it gets a real share action (reuse ReviewShare.tsx share-as-image infra). (4) Depth input (RICK-UX-02) is text-first; voice input is a later phase, and mic iconography is removed until voice actually ships.
- **Context:** Triage of the 2026-07-22 live UI/UX review of the guided tasting flow (RICK-UX-01..11, TASKS.md). Full design intent + acceptance criteria in DESIGN-BRIEF-RICK-SESSION.md.
- **Rationale:** Bridge-only keeps the batch shippable in one Claude Design session and avoids touching the composer (adjacent to CORE-IP scoring). The re-score prompt closes the loop the shelf card opens ("Palates evolve — worth another pour?") — the session that answers the question should also capture the answer. Shareable completion card: the styling already promises it and share infra exists. Text-first depth avoids designing affordances the product can't yet honor — the review's mic-icon finding showed exactly that failure mode.

### D-014: UI Definition of Done Adopted; Bottle-to-Rick Entry Is a Labeled Body CTA
- **Decision (Storm, 2026-08-30; landed 2026-09-17):** (1) MyWhiskeyPedia adopts the framework's two-tier `ui-definition-of-done` gate (framework DEC-017): Tier 1 = 17 universal checks in the deployed skill; Tier 2 = the 13 sourced WP items in DESIGN.md § UI Definition of Done; any task touching client/src/** is not QA-approvable without the sign-off block. (2) Entry to Rick from a bottle surface is a full-width, labeled primary CTA in the modal body ("Taste with Rick") — never a header icon (WP8). (3) Guided tasting gains per-phase Back; the footer's forward-only design is retired (WP6 / U2).
- **Context:** Two D-013-class defects shipped through QA (forward-only TastingSession, `Mic`-glyph-only mobile CTA in WhiskeyDetailModal) because ui-quality-gate was never deployable. Root cause + design in framework DEC-017 / TASK-044.
- **Rationale:** The gate encodes decisions already made (D-002, D-013, AUDIT-004, RICK-UX/RICK-DESIGN findings) as binary checks with a hard QA gate, plus tripwire tests where rules have mechanical signatures — same tamper-evident philosophy as the governance hooks.

### D-012: Rick House Page — 3-Zone Architecture Validated
- **Decision:** Rick House page uses three-zone layout: Atmosphere (ambient header), Shelf (AI suggestion cards), Journal (tasting history)
- **Context:** Existing Rick House components (`RickAtmosphere.tsx`, `RickShelf.tsx`, `RickJournal.tsx`) already implement this pattern. High-fidelity screen confirms the design direction.
- **Rationale:** The three zones create a progression from mood-setting (Atmosphere) to action (Shelf) to reflection (Journal). The page does something even if the user does nothing — suggestions are pre-generated from collection data. "Bartender who's there when you want him" pattern. Validated via high-fidelity HTML mockup at `/rick-house-redesign.html`.
