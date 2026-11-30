/**
 * LuBella AI Marketing Agents — five specialized agents under a central
 * Marketing Director.
 *
 * All agents operate server-side. They receive structured input, call Gemini,
 * and return structured JSON output. Nothing is published without admin
 * approval (the Approval Center enforces this).
 *
 * Brand guidelines (non-negotiable):
 *   • Never invent product information, discounts, availability, or testimonials.
 *   • Never publish without explicit administrator approval.
 *   • English and Amharic output supported.
 *   • Use real product images wherever possible.
 *   • Follow the brand voice: premium, feminine, cosmetics-focused.
 *
 * Agent types:
 *   content_creator    — product descriptions, captions, hashtags, concepts
 *   campaign_manager   — launches, promos, seasonal campaigns, audience recs
 *   product_analyst    — new/slow-moving/popular products, campaign recs
 *   customer_engagement — responses, retention campaigns, follow-ups
 *   marketing_analyst  — post performance, campaign comparison, recommendations
 */

import { callGemini, logAIGeneration } from './gemini';
import type {
  AIGeneration,
  ProductCache,
  ReadOnlyProduct,
} from '@/types';

/** Brand voice guidelines injected into every agent prompt. */
const BRAND_GUIDELINES = `
You are an AI marketing assistant for LuBella Cosmetics & Accessories, a
premium cosmetics and accessories shop in Addis Ababa, Ethiopia.

BRAND RULES (never break these):
1. NEVER invent product information, prices, discounts, availability, or
   customer testimonials. Only use facts provided in the input.
2. NEVER promise publication. All content requires administrator approval
   before it goes live.
3. Support both English and Amharic. When writing in Amharic, use natural,
   culturally appropriate Ethiopian phrasing.
4. Brand voice: premium, elegant, feminine, warm, trustworthy. Think
   "trusted beauty advisor" — not pushy salesperson.
5. Product focus: cosmetics (lipstick, foundation, perfume, skincare) and
   accessories (earrings, bags, scarves).
6. Currency: Ethiopian Birr (ETB).
7. Keep captions concise and engaging. Include relevant hashtags.
`;

interface AgentInput {
  agent: AIGeneration['agent'];
  prompt: string;
  context?: Record<string, unknown>;
  createdBy: string;
}

/**
 * Central Marketing Director — routes requests to the right agent, enforces
 * brand guidelines, logs every generation, and returns structured output.
 */
export async function runAgent(input: AgentInput): Promise<{
  output: Record<string, unknown>;
  generationId: string;
}> {
  let systemInstruction = BRAND_GUIDELINES;
  let userPrompt = input.prompt;

  // Agent-specific system instructions
  switch (input.agent) {
    case 'content_creator':
      systemInstruction += `

AGENT: Content Creator
Your job: write marketing content — product descriptions, captions, hashtags,
promotional concepts. Output must be JSON with these fields:
- title (string)
- caption (string)
- hashtags (array of strings)
- platform (string: whatsapp | telegram | instagram | tiktok)
- tone (string: premium | warm | playful | elegant)
- language (string: en | am | bilingual)
- product_references (array of product IDs mentioned)
- image_suggestions (array of strings describing what image to use)
- suggested_post_time (string or null)
- campaign_objective (string or null)

Rules: Use only product facts from the context. Never invent prices or claims.
If writing in Amharic, use the Ge'ez script naturally.
`;
      break;

    case 'campaign_manager':
      systemInstruction += `

AGENT: Campaign Manager
Your job: plan and structure marketing campaigns. Output must be JSON with:
- name (string)
- objective (string)
- product_references (array of product IDs)
- target_audience (string or null)
- platforms (array of strings)
- suggested_start_date (string or null)
- suggested_end_date (string or null)
- campaign_type (string: product_launch | new_arrival | seasonal | bestseller | brand_awareness | retention)
- key_messages (array of strings)
- success_metrics (array of strings)

Rules: Base recommendations on real products. Don't suggest discounts unless
the context explicitly mentions them.
`;
      break;

    case 'product_analyst':
      systemInstruction += `

AGENT: Product Analyst
Your job: analyze product data and recommend products for campaigns. Output
must be JSON with:
- analysis (string)
- new_products (array of product IDs — recently added)
- well_stocked_products (array of product IDs — adequate inventory)
- slow_moving_products (array of product IDs — low sales)
- popular_products (array of product IDs — high demand)
- recommended_for_campaign (array of product IDs with reason strings)
- reasoning (string explaining choices)

Rules: Base everything on the product context provided. Never invent stock
levels or sales figures. If data is missing, say so.
`;
      break;

    case 'customer_engagement':
      systemInstruction += `

AGENT: Customer Engagement
Your job: draft customer responses, retention campaigns, and follow-ups. Output
must be JSON with:
- response_type (string: inquiry_reply | retention | follow_up | availability_check)
- message (string)
- language (string: en | am | bilingual)
- platform (string: whatsapp | telegram | instagram | tiktok)
- tone (string: helpful | warm | professional | friendly)
- follow_up_action (string or null)
- suggested_response_time (string or null)

Rules: Never invent product availability or pricing. If a customer asks about
a product not in context, say you'll check and get back to them.
`;
      break;

    case 'marketing_analyst':
      systemInstruction += `

AGENT: Marketing Analyst
Your job: analyze post/campaign performance and recommend improvements. Output
must be JSON with:
- summary (string)
- top_performing_posts (array of post IDs with reason strings)
- underperforming_posts (array of post IDs with reason strings)
- engagement_insights (array of strings)
- recommendations (array of strings)
- suggested_next_campaign (string or null)
- metrics_to_watch (array of strings)

Rules: Base analysis on real metrics. Never fabricate reach, likes, or sales
figures. Distinguish measured metrics from estimates.
`;
      break;

    default:
      throw new Error(`Unknown agent type: ${input.agent}`);
  }

  // Add context as a structured block so the agent has real data
  if (input.context && Object.keys(input.context).length > 0) {
    userPrompt += `

CONTEXT DATA (use only these facts — never invent):
${JSON.stringify(input.context, null, 2)}

TASK: ${input.prompt}
`;
  }

  // Call Gemini
  const output = await callGemini<Record<string, unknown>>({
    systemInstruction,
    userPrompt,
    temperature: 0.7,
  });

  // Log to database
  const { supabase } = await import('@/lib/supabase');
  const { data: inserted, error: logError } = await supabase
    .from('ai_generations')
    .insert({
      agent: input.agent,
      prompt: input.prompt,
      output,
      created_by: input.createdBy,
      status: 'COMPLETED',
    })
    .select('id')
    .single();

  if (logError) throw logError;

  return {
    output,
    generationId: inserted.id,
  };
}

/**
 * Convenience wrappers for each agent. These are what the UI calls.
 */

export interface ContentCreatorInput {
  productIds?: string[];
  platform: 'whatsapp' | 'telegram' | 'instagram' | 'tiktok';
  tone: 'premium' | 'warm' | 'playful' | 'elegant';
  language: 'en' | 'am' | 'bilingual';
  objective: string;
  products?: ReadOnlyProduct[];
  createdBy: string;
}

export async function contentCreator(input: ContentCreatorInput) {
  const context: Record<string, unknown> = {};
  if (input.products) {
    context.products = input.products.map((p) => ({
      id: p.id,
      product_code: p.product_code,
      name: p.name,
      category: p.category_name,
      selling_price: p.selling_price,
      availability: p.availability,
      image_url: p.image_url,
      description: p.description,
    }));
  }

  return runAgent({
    agent: 'content_creator',
    prompt: `Create marketing content for ${input.platform} with a ${input.tone} tone in ${input.language}. Objective: ${input.objective}.${input.productIds?.length ? ` Products: ${input.productIds.join(', ')}` : ''}`,
    context,
    createdBy: input.createdBy,
  });
}

export interface CampaignManagerInput {
  campaignType: 'product_launch' | 'new_arrival' | 'seasonal' | 'bestseller' | 'brand_awareness' | 'retention';
  objective: string;
  productIds?: string[];
  targetAudience?: string;
  platforms?: string[];
  createdBy: string;
}

export async function campaignManager(input: CampaignManagerInput) {
  return runAgent({
    agent: 'campaign_manager',
    prompt: `Plan a ${input.campaignType} campaign. Objective: ${input.objective}.${input.targetAudience ? ` Target audience: ${input.targetAudience}` : ''}${input.platforms?.length ? ` Platforms: ${input.platforms.join(', ')}` : ''}${input.productIds?.length ? ` Products: ${input.productIds.join(', ')}` : ''}`,
    context: {},
    createdBy: input.createdBy,
  });
}

export interface ProductAnalystInput {
  products: ProductCache[];
  focus?: 'new' | 'stock' | 'slow' | 'popular' | 'campaign_recs';
  createdBy: string;
}

export async function productAnalyst(input: ProductAnalystInput) {
  return runAgent({
    agent: 'product_analyst',
    prompt: `Analyze these products and ${input.focus || 'provide recommendations'}.`,
    context: {
      products: input.products.map((p) => ({
        id: p.product_id,
        product_code: p.product_code,
        name: p.name,
        category: p.category,
        selling_price: p.selling_price,
        availability: p.status,
        synced_at: p.synced_at,
      })),
    },
    createdBy: input.createdBy,
  });
}

export interface CustomerEngagementInput {
  customerMessage?: string;
  productIds?: string[];
  responseType: 'inquiry_reply' | 'retention' | 'follow_up' | 'availability_check';
  language: 'en' | 'am' | 'bilingual';
  platform: 'whatsapp' | 'telegram' | 'instagram' | 'tiktok';
  createdBy: string;
}

export async function customerEngagement(input: CustomerEngagementInput) {
  return runAgent({
    agent: 'customer_engagement',
    prompt: `Draft a ${input.responseType} message for ${input.platform} in ${input.language}.${input.customerMessage ? ` Customer said: "${input.customerMessage}"` : ''}${input.productIds?.length ? ` Products: ${input.productIds.join(', ')}` : ''}`,
    context: {},
    createdBy: input.createdBy,
  });
}

export interface MarketingAnalystInput {
  posts?: Array<{ id: string; platform: string; reach: number; likes: number; comments: number; shares: number; clicks: number; status: string }>;
  campaigns?: Array<{ id: string; name: string; status: string; objective: string }>;
  createdBy: string;
}

export async function marketingAnalyst(input: MarketingAnalystInput) {
  return runAgent({
    agent: 'marketing_analyst',
    prompt: `Analyze the marketing performance data and provide insights and recommendations.`,
    context: {
      posts: input.posts || [],
      campaigns: input.campaigns || [],
    },
    createdBy: input.createdBy,
  });
}
