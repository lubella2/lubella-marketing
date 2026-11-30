/**
 * Gemini AI client — server-side only.
 *
 * The GEMINI_API_KEY never reaches the browser. All AI generation happens
 * here, in API routes, and the result is returned to the client as structured
 * JSON. The browser never sees the key and never calls Gemini directly.
 *
 * Free tier: Gemini 1.5 Flash (free tier, rate-limited). Configurable model
 * selection via env var GEMINI_MODEL.
 *
 * All outputs are structured JSON — no free text that could invent product
 * claims, prices, or testimonials.
 */
import type {
  AIGeneration,
  ContentPost,
} from '@/types';

const GEMINI_API_KEY = process.env.GEMINI_API_KEY;
const GEMINI_MODEL =
  process.env.GEMINI_MODEL || 'gemini-1.5-flash';

const GEMINI_ENDPOINT = `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent`;

if (!GEMINI_API_KEY) {
  // Don't throw at import time — Next.js static build runs without env vars.
  // Throw at call time instead.
}

/**
 * Call Gemini with a structured JSON schema and return the parsed object.
 * The prompt instructs the model to output only valid JSON matching the schema.
 */
export async function callGemini<T = unknown>({
  systemInstruction,
  userPrompt,
  responseMimeType = 'application/json',
  temperature = 0.7,
}: {
  systemInstruction?: string;
  userPrompt: string;
  responseMimeType?: string;
  temperature?: number;
}): Promise<T> {
  if (!GEMINI_API_KEY) {
    throw new Error(
      'GEMINI_API_KEY is not configured. Add it to .env.local (free tier at makersuite.google.com).',
    );
  }

  const contents = [
    {
      role: 'user',
      parts: [{ text: userPrompt }],
    },
  ];

  const systemContent = systemInstruction
    ? [{ role: 'user', parts: [{ text: systemInstruction }] }]
    : undefined;

  const body: Record<string, unknown> = {
    contents,
    generationConfig: {
      temperature,
      responseMimeType,
    },
  };

  if (systemContent) {
    body['systemInstruction'] = systemContent[0];
  }

  const res = await fetch(GEMINI_ENDPOINT, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-goog-api-key': GEMINI_API_KEY,
    },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(60_000),
  });

  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(
      `Gemini API failed (${res.status}): ${text || res.statusText}`,
    );
  }

  const data = await res.json();
  const text = data.candidates?.[0]?.content?.parts?.[0]?.text;

  if (!text) {
    throw new Error('Gemini returned no content.');
  }

  // Gemini wraps JSON in markdown code fences sometimes; strip them.
  const cleaned = text.replace(/```json\n?/g, '').replace(/```\n?/g, '').trim();

  return JSON.parse(cleaned) as T;
}

/**
 * Log an AI generation to the database (audit trail).
 */
export async function logAIGeneration(input: {
  agent: AIGeneration['agent'];
  prompt: string;
  output: Record<string, unknown>;
  createdBy: string;
  status: AIGeneration['status'];
}) {
  const { supabase } = await import('@/lib/supabase');
  const { error } = await supabase.from('ai_generations').insert({
    agent: input.agent,
    prompt: input.prompt,
    output: input.output,
    created_by: input.createdBy,
    status: input.status,
  });
  if (error) throw error;
}

export { GEMINI_API_KEY, GEMINI_MODEL };
export type { AIGeneration, ContentPost };
