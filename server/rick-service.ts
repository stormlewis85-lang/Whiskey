/**
 * Rick House - AI Tasting Guide Script Generation Service
 * Uses Claude API with Rick's character prompt to generate tasting scripts
 */

import { readFileSync } from 'fs';
import { join } from 'path';
import type { ToolUnion } from '@anthropic-ai/sdk/resources/messages/messages';
import { storage } from './storage';
import { getRickConfig } from './rick-config';
import logger from './lib/logger';

// TypeScript interface for Rick's tasting script
export interface RickScript {
  visual: string;
  nose: string;
  palate: string;
  finish: string;
  ricksTake: string;
  quip: string;
  metadata?: RickScriptMetadata;
}

// TypeScript interface for Rick's review guide script
export interface RickReviewScript {
  intro: string;
  visual: string;
  nose: string;
  mouthfeel: string;
  taste: string;
  finish: string;
  value: string;
  closing: string;
  quip: string;
  metadata?: RickScriptMetadata;
}

export interface RickScriptMetadata {
  whiskeyId: number;
  whiskeyName: string;
  mode: 'guided' | 'notes';
  generatedAt: string;
  personalized: boolean;
  communityReviewCount: number;
}

export interface GenerateScriptInput {
  whiskeyId: number;
  userId: number;
  mode: 'guided' | 'notes';
}

export interface GenerateScriptResult {
  script: RickScript;
  cached: boolean;
  whiskeyName: string;
  mode: 'guided' | 'notes';
}

// Load the Rick character prompt
function loadRickPrompt(): string {
  try {
    const promptPath = join(process.cwd(), 'server', 'prompts', 'rick-house.md');
    return readFileSync(promptPath, 'utf-8');
  } catch (error) {
    console.error('Failed to load Rick prompt:', error);
    throw new Error('Rick House configuration error: prompt file not found');
  }
}

// Load the Rick review guide prompt
function loadRickReviewPrompt(): string {
  try {
    const promptPath = join(process.cwd(), 'server', 'prompts', 'rick-review-guide.md');
    return readFileSync(promptPath, 'utf-8');
  } catch (error) {
    console.error('Failed to load Rick review guide prompt:', error);
    throw new Error('Rick House configuration error: review guide prompt file not found');
  }
}

// Build the full prompt for Claude
function buildPrompt(
  rickCharacter: string,
  whiskey: { name: string; distillery?: string | null; type?: string | null; age?: number | null; abv?: number | null; price?: number | null },
  communityNotes: Awaited<ReturnType<typeof storage.getCommunityNotes>>,
  palateProfile: Awaited<ReturnType<typeof storage.getPalateProfile>> | null,
  mode: 'guided' | 'notes',
  recentQuips: string[] = []
): string {
  const modeInstructions = mode === 'guided'
    ? `Use "Guide Me" mode: Full walkthrough experience.
- Write 3-5 sentences per section
- Tell them what to DO (pour, hold, swirl, nose, sip)
- Include educational tidbits naturally
- Use phrases like "Take your time...", "When you're ready...", "Now..."
- Be warm and encouraging, like teaching a friend`
    : `Use "Just Notes" mode: Brief and direct.
- Write 1-2 sentences per section
- Just describe what they'll find, not how to taste
- Respect that they know what they're doing
- Get to the point with flavor notes and your take`;

  let whiskeyDetails = `
## Whiskey Details
- Name: ${whiskey.name}
- Distillery: ${whiskey.distillery || 'Unknown'}
- Type: ${whiskey.type || 'Whiskey'}
- Age: ${whiskey.age ? `${whiskey.age} years` : 'No Age Statement'}
- ABV: ${whiskey.abv ? `${whiskey.abv}%` : 'Unknown'}
- Price: ${whiskey.price ? `$${whiskey.price}` : 'Unknown'}
`;

  let communitySection = '';
  if (communityNotes && communityNotes.totalReviews > 0) {
    communitySection = `
## Community Tasting Notes (${communityNotes.totalReviews} reviews)
- Average Overall Score: ${communityNotes.averageScores.overall || 'N/A'}
- Top Nose Notes: ${communityNotes.topFlavors.nose.map(f => f.flavor).join(', ') || 'None recorded'}
- Top Taste Notes: ${communityNotes.topFlavors.taste.map(f => f.flavor).join(', ') || 'None recorded'}
- Top Finish Notes: ${communityNotes.topFlavors.finish.map(f => f.flavor).join(', ') || 'None recorded'}
`;
  } else {
    // Zero reviews case - guide Rick to use whiskey metadata
    const typeHint = whiskey.type ? `As a ${whiskey.type}, expect typical characteristics of that style.` : '';
    const ageHint = whiskey.age ? `At ${whiskey.age} years, expect appropriate oak influence and maturity.` : '';
    const abvHint = whiskey.abv ? `At ${whiskey.abv}% ABV, ${whiskey.abv > 50 ? 'expect some heat and intensity' : 'should be approachable'}.` : '';
    const distilleryHint = whiskey.distillery ? `${whiskey.distillery} is known for their house style - use that as a reference.` : '';

    communitySection = `
## Community Notes
No community reviews available for this whiskey yet in this app.

If you recognize this specific bottle, draw on what you actually know about it — its reviewed profile, typical notes, and reputation. Use web search to confirm or fill gaps if you're unsure.

Only if the bottle is genuinely unfamiliar to you, fall back to educated expectations from the specs:
${typeHint}
${ageHint}
${abvHint}
${distilleryHint}

In that fallback case only, be honest that you haven't heard much chatter about this one.
`;
  }

  let personalizationSection = '';
  if (palateProfile && palateProfile.reviewCount >= 5) {
    const topFlavors = palateProfile.topFlavors.all.slice(0, 5).map(f => f.flavor).join(', ');
    const topTypes = palateProfile.preferredTypes.slice(0, 3).map(t => t.type).join(', ');
    personalizationSection = `
## Taster's Palate Profile (${palateProfile.reviewCount} reviews)
- Scoring tendency: ${palateProfile.scoringTendencies.tendency}
- Commonly detected flavors: ${topFlavors || 'Not enough data'}
- Preferred whiskey types: ${topTypes || 'Varied'}
- Consider referencing their preferences naturally in your script.
`;
  }

  // Build quips avoidance section
  let quipsSection = '';
  if (recentQuips.length > 0) {
    quipsSection = `
## Quips to Avoid (recently used)
Do NOT use these quips - pick a different one from the list:
${recentQuips.map(q => `- "${q}"`).join('\n')}
`;
  }

  return `${rickCharacter}

---

# Current Task

${modeInstructions}

${whiskeyDetails}
${communitySection}
${personalizationSection}
${quipsSection}
Generate a tasting script for this whiskey in Rick House's voice. Return ONLY valid JSON matching this structure:

{
  "visual": "string - What to observe when looking at the pour",
  "nose": "string - How to approach the aroma and what to expect",
  "palate": "string - The tasting experience and flavors",
  "finish": "string - How it ends and what lingers",
  "ricksTake": "string - Rick's honest assessment",
  "quip": "string - One of Rick's wisdom lines from the list"
}

Remember: No markdown, no code blocks, just the raw JSON object.`;
}

// Server-side web search tool — lets Rick look up real reviews for bottles
// he's unsure about. max_uses bounds per-request search cost.
// SDK 0.71 types predate the web_search_20260209 variant; the API accepts it,
// hence the cast. Remove the cast on next SDK upgrade.
const WEB_SEARCH_TOOL = {
  type: 'web_search_20260209',
  name: 'web_search',
  max_uses: 3,
} as unknown as ToolUnion;

// With web search enabled, the response contains tool-use and search-result
// blocks alongside text, and cited text can be split across multiple text
// blocks — concatenate every text block instead of reading content[0].
function extractResponseText(content: Array<{ type: string; text?: string }>): string {
  return content
    .filter(block => block.type === 'text' && typeof block.text === 'string')
    .map(block => block.text)
    .join('');
}

// Parse Claude's response to extract the JSON script
function parseScriptResponse(responseText: string): RickScript {
  // Try to extract JSON from the response
  let jsonStr = responseText.trim();

  // Remove markdown code blocks if present
  const jsonMatch = responseText.match(/\{[\s\S]*\}/);
  if (jsonMatch) {
    jsonStr = jsonMatch[0];
  }

  try {
    const parsed = JSON.parse(jsonStr);

    // Validate required fields
    const requiredFields: (keyof RickScript)[] = ['visual', 'nose', 'palate', 'finish', 'ricksTake', 'quip'];
    for (const field of requiredFields) {
      if (typeof parsed[field] !== 'string') {
        throw new Error(`Missing or invalid field: ${field}`);
      }
    }

    return parsed as RickScript;
  } catch (error) {
    console.error('Failed to parse Rick script:', error);
    console.error('Raw response:', responseText);
    throw new Error('Failed to parse AI response as valid script');
  }
}

/**
 * Generate a tasting script using Claude API with Rick's persona
 * Implements caching: returns cached script if valid (<7 days old AND review count unchanged)
 */
export async function generateRickScript(input: GenerateScriptInput): Promise<GenerateScriptResult> {
  const config = getRickConfig();

  if (!config.anthropicApiKey) {
    throw new Error('Anthropic API key not configured');
  }

  // Get whiskey details
  const whiskey = await storage.getWhiskey(input.whiskeyId, input.userId);
  if (!whiskey) {
    throw new Error('Whiskey not found or not accessible');
  }

  // Check for cached script first
  const cachedScript = await storage.getCachedScript(input.whiskeyId, input.mode);
  if (cachedScript) {
    console.log(`Using cached script for whiskey ${input.whiskeyId}`);
    const scriptJson = cachedScript.scriptJson as RickScript;
    return {
      script: scriptJson,
      cached: true,
      whiskeyName: whiskey.name,
      mode: input.mode
    };
  }

  // No valid cache - generate new script
  console.log(`Generating new script for whiskey ${input.whiskeyId}`);

  // Get community notes for this whiskey
  const communityNotes = await storage.getCommunityNotes(input.whiskeyId);

  // Get user's palate profile for personalization
  let palateProfile = null;
  try {
    palateProfile = await storage.getPalateProfile(input.userId);
  } catch (error) {
    // Palate profile is optional, continue without it
    console.log('Could not fetch palate profile:', error);
  }

  // Load Rick's character prompt
  const rickCharacter = loadRickPrompt();

  // Get recent quips to avoid repetition
  const recentQuips = await storage.getRecentQuips(input.userId, 5);

  // Build the full prompt
  const prompt = buildPrompt(rickCharacter, whiskey, communityNotes, palateProfile, input.mode, recentQuips);

  // Call Claude API
  const Anthropic = (await import("@anthropic-ai/sdk")).default;
  const anthropic = new Anthropic({ apiKey: config.anthropicApiKey });

  const message = await anthropic.messages.create({
    model: "claude-sonnet-5",
    thinking: { type: "disabled" },
    max_tokens: 4096,
    tools: [WEB_SEARCH_TOOL],
    messages: [{ role: "user", content: prompt }]
  });

  // Extract text from response
  const responseText = extractResponseText(message.content);

  // Parse the script
  const script = parseScriptResponse(responseText);

  // Add metadata to the script
  const isPersonalized = palateProfile !== null && palateProfile.reviewCount >= 5;
  script.metadata = {
    whiskeyId: input.whiskeyId,
    whiskeyName: whiskey.name,
    mode: input.mode,
    generatedAt: new Date().toISOString(),
    personalized: isPersonalized,
    communityReviewCount: communityNotes?.totalReviews || 0,
  };

  // Save to cache for future requests
  try {
    await storage.saveScriptCache(input.whiskeyId, script as unknown as Record<string, unknown>, input.mode);
    console.log(`Cached script for whiskey ${input.whiskeyId}`);
  } catch (cacheError) {
    // Don't fail the request if caching fails
    console.error('Failed to cache script:', cacheError);
  }

  return {
    script,
    cached: false,
    whiskeyName: whiskey.name,
    mode: input.mode
  };
}

// Build the review guide prompt for Claude
function buildReviewGuidePrompt(
  rickCharacter: string,
  whiskey: { name: string; distillery?: string | null; type?: string | null; age?: number | null; abv?: number | null; price?: number | null },
  recentQuips: string[] = []
): string {
  let whiskeyDetails = `
## Whiskey Being Reviewed
- Name: ${whiskey.name}
- Distillery: ${whiskey.distillery || 'Unknown'}
- Type: ${whiskey.type || 'Whiskey'}
- Age: ${whiskey.age ? `${whiskey.age} years` : 'No Age Statement'}
- ABV: ${whiskey.abv ? `${whiskey.abv}%` : 'Unknown'}
- Price: ${whiskey.price ? `$${whiskey.price}` : 'Unknown'}
`;

  // Build quips avoidance section
  let quipsSection = '';
  if (recentQuips.length > 0) {
    quipsSection = `
## Quips to Avoid (recently used)
Do NOT use these quips - pick a different one:
${recentQuips.map(q => `- "${q}"`).join('\n')}
`;
  }

  return `${rickCharacter}

---

# Current Task

Generate a REVIEW GUIDE script for this whiskey. You're helping someone score and document their tasting.

${whiskeyDetails}
${quipsSection}

Mix generic evaluation guidance with whiskey-specific expectations. If you recognize this specific bottle, ground your guidance in its actual known profile — use web search to confirm current consensus if you're unsure. Never claim ignorance of a well-known bottle. Help them think about scoring without being prescriptive about what score to give.

Return ONLY valid JSON matching this structure:

{
  "intro": "1-2 sentences - Welcome, mention the whiskey, set the tone",
  "visual": "2-3 sentences - Guide them on observing color, clarity, legs",
  "nose": "3-4 sentences - Nosing guidance with what makes a good nose score",
  "mouthfeel": "2-3 sentences - Texture evaluation, what to consider for scoring",
  "taste": "3-4 sentences - Flavor evaluation, complexity, balance considerations",
  "finish": "2-3 sentences - Aftertaste quality, length, scoring thoughts",
  "value": "2-3 sentences - Worth assessment based on price point",
  "closing": "2 sentences - Encourage them to write their summary",
  "quip": "One of Rick's wisdom lines"
}

Remember: No markdown, no code blocks, just the raw JSON object.`;
}

// Parse review guide response
function parseReviewGuideResponse(responseText: string): RickReviewScript {
  let jsonStr = responseText.trim();

  // Remove markdown code blocks if present
  const jsonMatch = responseText.match(/\{[\s\S]*\}/);
  if (jsonMatch) {
    jsonStr = jsonMatch[0];
  }

  try {
    const parsed = JSON.parse(jsonStr);

    // Validate required fields
    const requiredFields: (keyof RickReviewScript)[] = [
      'intro', 'visual', 'nose', 'mouthfeel', 'taste', 'finish', 'value', 'closing', 'quip'
    ];
    for (const field of requiredFields) {
      if (typeof parsed[field] !== 'string') {
        throw new Error(`Missing or invalid field: ${field}`);
      }
    }

    return parsed as RickReviewScript;
  } catch (error) {
    console.error('Failed to parse Rick review guide script:', error);
    console.error('Raw response:', responseText);
    throw new Error('Failed to parse AI response as valid review guide script');
  }
}

export interface GenerateReviewGuideInput {
  whiskeyId: number;
  userId: number;
}

export interface GenerateReviewGuideResult {
  script: RickReviewScript;
  whiskeyName: string;
}

/**
 * Generate a review guide script using Claude API with Rick's persona
 * This guides users through scoring each aspect of their review
 */
/**
 * Generate a personalized palate exercise using Claude API
 * Analyzes user's palate profile gaps and creates targeted training exercises
 */
export async function generatePalateExercise(userId: number): Promise<{
  title: string;
  description: string;
  exerciseType: string;
  difficulty: string;
  instructions: any;
  targetFlavors: string[];
}> {
  const config = getRickConfig();

  if (!config.anthropicApiKey) {
    throw new Error('Anthropic API key not configured');
  }

  // Get user's palate profile for personalization
  let palateProfile = null;
  try {
    palateProfile = await storage.getPalateProfile(userId);
  } catch (error) {
    // Continue without palate profile
  }

  const profileContext = palateProfile && palateProfile.reviewCount >= 3
    ? `User's palate profile (${palateProfile.reviewCount} reviews):
- Scoring tendency: ${palateProfile.scoringTendencies.tendency}
- Average scores: Nose ${palateProfile.scoringTendencies.averageNose?.toFixed(1)}, Taste ${palateProfile.scoringTendencies.averageTaste?.toFixed(1)}, Finish ${palateProfile.scoringTendencies.averageFinish?.toFixed(1)}, Mouthfeel ${palateProfile.scoringTendencies.averageMouthfeel?.toFixed(1)}
- Top flavors: ${palateProfile.topFlavors.all?.slice(0, 8).map((f: any) => f.flavor).join(', ') || 'none yet'}
- Preferred types: ${palateProfile.preferredTypes?.slice(0, 3).map((t: any) => t.type).join(', ') || 'various'}`
    : 'New user with limited review history. Focus on foundational exercises.';

  const exerciseTypes = ['nose_training', 'blind_comparison', 'flavor_isolation', 'palate_calibration'];
  const randomType = exerciseTypes[Math.floor(Math.random() * exerciseTypes.length)];

  const prompt = `You are Rick, a friendly whiskey expert and palate coach. Generate a personalized palate development exercise.

${profileContext}

Exercise type requested: ${randomType}

Generate a single exercise in this EXACT JSON format (no markdown, no code fences):
{
  "title": "Short catchy title",
  "description": "2-3 sentence description of what this exercise trains",
  "exerciseType": "${randomType}",
  "difficulty": "beginner|intermediate|advanced|expert",
  "instructions": [
    "Step 1...",
    "Step 2...",
    "Step 3...",
    "Step 4..."
  ],
  "targetFlavors": ["flavor1", "flavor2", "flavor3"]
}

Guidelines:
- For nose_training: Focus on identifying specific aromas, comparing neat vs. with water
- For blind_comparison: Compare 2-3 similar whiskeys side by side without labels
- For flavor_isolation: Focus on isolating one specific flavor component
- For palate_calibration: Score the same whiskey on different days to check consistency
- Difficulty should match user's experience level
- Target flavors they haven't identified much (gaps in their profile)
- Keep instructions practical and fun, 4-6 steps`;

  const Anthropic = (await import("@anthropic-ai/sdk")).default;
  const anthropic = new Anthropic({ apiKey: config.anthropicApiKey });

  const message = await anthropic.messages.create({
    model: "claude-sonnet-5",
    thinking: { type: "disabled" },
    max_tokens: 1024,
    messages: [{ role: "user", content: prompt }]
  });

  const responseText = message.content[0].type === 'text' ? message.content[0].text : '';

  try {
    // Strip any markdown code fences
    const cleaned = responseText.replace(/```json?\s*/g, '').replace(/```\s*/g, '').trim();
    const exercise = JSON.parse(cleaned);
    return {
      title: exercise.title || 'Palate Exercise',
      description: exercise.description || 'Train your palate with this exercise.',
      exerciseType: exercise.exerciseType || randomType,
      difficulty: exercise.difficulty || 'beginner',
      instructions: exercise.instructions || ['Complete the exercise.'],
      targetFlavors: exercise.targetFlavors || [],
    };
  } catch {
    // Fallback if parsing fails
    return {
      title: 'Nose Training Basics',
      description: 'Practice identifying primary aromas in your next pour.',
      exerciseType: randomType,
      difficulty: 'beginner',
      instructions: [
        'Pour a dram of any whiskey you have on hand.',
        'Before tasting, spend 30 seconds just nosing the glass at different distances.',
        'Write down 3 aromas you detect — be specific (e.g., "brown sugar" not just "sweet").',
        'Add a few drops of water and nose again. Note what changes.',
      ],
      targetFlavors: ['vanilla', 'caramel', 'oak'],
    };
  }
}

export async function generateRickReviewGuide(input: GenerateReviewGuideInput): Promise<GenerateReviewGuideResult> {
  const config = getRickConfig();

  if (!config.anthropicApiKey) {
    throw new Error('Anthropic API key not configured');
  }

  // Get whiskey details
  const whiskey = await storage.getWhiskey(input.whiskeyId, input.userId);
  if (!whiskey) {
    throw new Error('Whiskey not found or not accessible');
  }

  console.log(`Generating review guide for whiskey ${input.whiskeyId}: ${whiskey.name}`);

  // Load Rick's review guide prompt
  const rickCharacter = loadRickReviewPrompt();

  // Get recent quips to avoid repetition
  const recentQuips = await storage.getRecentQuips(input.userId, 5);

  // Build the prompt
  const prompt = buildReviewGuidePrompt(rickCharacter, whiskey, recentQuips);

  // Call Claude API
  const Anthropic = (await import("@anthropic-ai/sdk")).default;
  const anthropic = new Anthropic({ apiKey: config.anthropicApiKey });

  const message = await anthropic.messages.create({
    model: "claude-sonnet-5",
    thinking: { type: "disabled" },
    max_tokens: 4096,
    tools: [WEB_SEARCH_TOOL],
    messages: [{ role: "user", content: prompt }]
  });

  // Extract text from response
  const responseText = extractResponseText(message.content);

  // Parse the script
  const script = parseReviewGuideResponse(responseText);

  // Add metadata
  script.metadata = {
    whiskeyId: input.whiskeyId,
    whiskeyName: whiskey.name,
    mode: 'guided',
    generatedAt: new Date().toISOString(),
    personalized: false,
    communityReviewCount: 0,
  };

  return {
    script,
    whiskeyName: whiskey.name
  };
}

// ==================== ASK RICK (mid-session Q&A) ====================

// A single question/answer exchange, scoped to one phase of a session
export interface AskExchange {
  question: string;
  answer: string;
  handBack: string;
  at: string;
}

export interface AskRickInput {
  whiskey: { name: string; distillery?: string | null; type?: string | null; age?: number | null; abv?: number | null; price?: number | null };
  phase: string; // one of: visual | nose | palate | finish | ricksTake
  phaseProse: string; // Rick's existing script prose for this phase
  question: string;
  priorExchanges?: AskExchange[]; // earlier Q&A for this same phase, oldest first
}

export interface AskRickResult {
  answer: string;
  handBack: string;
}

const ASK_PHASE_LABELS: Record<string, string> = {
  visual: 'Visual',
  nose: 'Nose',
  palate: 'Palate',
  finish: 'Finish',
  ricksTake: "Rick's Take",
};

// Build the prompt for a single in-session question
function buildAskPrompt(
  rickCharacter: string,
  whiskey: AskRickInput['whiskey'],
  phase: string,
  phaseProse: string,
  question: string,
  priorExchanges: AskExchange[]
): string {
  const phaseLabel = ASK_PHASE_LABELS[phase] || phase;

  const whiskeyDetails = `
## Whiskey Being Tasted
- Name: ${whiskey.name}
- Distillery: ${whiskey.distillery || 'Unknown'}
- Type: ${whiskey.type || 'Whiskey'}
- Age: ${whiskey.age ? `${whiskey.age} years` : 'No Age Statement'}
- ABV: ${whiskey.abv ? `${whiskey.abv}%` : 'Unknown'}
- Price: ${whiskey.price ? `$${whiskey.price}` : 'Unknown'}
`;

  let historySection = '';
  if (priorExchanges.length > 0) {
    historySection = `
## Earlier in this ${phaseLabel} phase, they already asked you:
${priorExchanges.map((ex, i) => `${i + 1}. Q: "${ex.question}"\n   A: "${ex.answer}"`).join('\n')}

Don't repeat yourself — build on what you already told them.
`;
  }

  return `${rickCharacter}

---

# Current Task

The taster is mid-session, currently in the **${phaseLabel}** phase of a guided tasting. Here's what you (Rick) already told them for this phase:

"${phaseProse}"
${whiskeyDetails}
${historySection}
They just interrupted with a question:

"${question}"

Answer them in character as Rick — short and conversational, like you're standing right there with the glass in front of you. 2-4 sentences, no bullet points, no headers, no markdown. Then give a one-line hand-back that gently nudges their attention back to the glass in front of them (back to looking/nosing/sipping, matched to the ${phaseLabel} phase) — a separate, short sentence.

Return ONLY valid JSON matching this structure:

{
  "answer": "string - Rick's in-character answer, 2-4 sentences",
  "handBack": "string - one short sentence bringing them back to the tasting"
}

Remember: No markdown, no code blocks, just the raw JSON object.`;
}

// Parse Claude's response to an ask-Rick question
function parseAskResponse(responseText: string): AskRickResult {
  let jsonStr = responseText.trim();

  const jsonMatch = responseText.match(/\{[\s\S]*\}/);
  if (jsonMatch) {
    jsonStr = jsonMatch[0];
  }

  try {
    const parsed = JSON.parse(jsonStr);

    if (typeof parsed.answer !== 'string' || typeof parsed.handBack !== 'string') {
      throw new Error('Missing or invalid answer/handBack field');
    }

    return { answer: parsed.answer, handBack: parsed.handBack };
  } catch (error) {
    logger.error('Failed to parse Rick ask response', error, responseText);
    throw new Error('Failed to parse AI response as valid answer');
  }
}

/**
 * Answer a single in-session question, in character as Rick, grounded in
 * the session's whiskey, the current phase's prose, and any prior exchanges
 * asked during that same phase. Short answer + a one-line hand-back to the
 * tasting — depth is bounded, this never replaces the main script.
 */
export async function askRick(input: AskRickInput): Promise<AskRickResult> {
  const config = getRickConfig();

  if (!config.anthropicApiKey) {
    throw new Error('Anthropic API key not configured');
  }

  const rickCharacter = loadRickPrompt();

  const prompt = buildAskPrompt(
    rickCharacter,
    input.whiskey,
    input.phase,
    input.phaseProse,
    input.question,
    input.priorExchanges || []
  );

  logger.info(`Ask Rick: phase=${input.phase} whiskey=${input.whiskey.name}`);

  const Anthropic = (await import("@anthropic-ai/sdk")).default;
  const anthropic = new Anthropic({ apiKey: config.anthropicApiKey });

  const message = await anthropic.messages.create({
    model: "claude-sonnet-5",
    thinking: { type: "disabled" },
    max_tokens: 512,
    messages: [{ role: "user", content: prompt }]
  });

  const responseText = message.content[0].type === 'text' ? message.content[0].text : '';

  return parseAskResponse(responseText);
}
