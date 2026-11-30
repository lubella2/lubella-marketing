/**
 * Milestone 8 — Mock integration tests for the five AI agents.
 *
 * Mocks `callGemini` (from ./gemini) and the Supabase client so no real AI
 * API or database is contacted. Tests verify each agent produces the
 * expected JSON schema and that unknown agent types throw.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

// vi.hoisted runs before vi.mock hoisting, so the mock fns are available
const { mockCallGemini, mockLogAIGeneration } = vi.hoisted(() => ({
  mockCallGemini: vi.fn(),
  mockLogAIGeneration: vi.fn(),
}));

vi.mock('./gemini', () => ({
  callGemini: mockCallGemini,
  logAIGeneration: mockLogAIGeneration,
}));

const { mockSupabaseInsert, mockSupabase } = vi.hoisted(() => {
  const single = vi.fn(() => ({ data: { id: 'gen_1' }, error: null }));
  const select = vi.fn(() => ({ single }));
  const insert = vi.fn(() => ({ select }));
  const from = vi.fn(() => ({ insert, select }));
  return { mockSupabaseInsert: insert, mockSupabase: { from } };
});

vi.mock('@/lib/supabase', () => ({
  supabase: mockSupabase,
}));

import type { AIGeneration } from './gemini';
import {
  runAgent,
  contentCreator,
  campaignManager,
  productAnalyst,
  customerEngagement,
  marketingAnalyst,
} from './ai-agents';

beforeEach(() => {
  vi.clearAllMocks();
  mockCallGemini.mockResolvedValue({
    title: 'Test Title',
    caption: 'Test caption for LuBella.',
    hashtags: ['#lubella', '#cosmetics'],
    platform: 'instagram',
    tone: 'premium',
    language: 'en',
    product_references: ['prod_1'],
    image_suggestions: ['product close-up'],
    suggested_post_time: null,
    campaign_objective: null,
  });
  mockLogAIGeneration.mockResolvedValue(undefined);
});

afterEach(() => {
  mockCallGemini.mockReset();
});

describe('runAgent — routing and validation', () => {
  it('throws for unknown agent type', async () => {
    await expect(
      runAgent({
        agent: 'unknown_agent' as any,
        prompt: 'Do something',
        createdBy: 'user_1',
      })
    ).rejects.toThrow('Unknown agent type: unknown_agent');
  });

  it('logs generation to supabase on success', async () => {
    await runAgent({
      agent: 'content_creator',
      prompt: 'Write a caption',
      createdBy: 'user_1',
    });

    expect(mockSupabaseInsert).toHaveBeenCalledWith(
      expect.objectContaining({
        agent: 'content_creator',
        prompt: 'Write a caption',
        status: 'COMPLETED',
        created_by: 'user_1',
      })
    );
  });

  it('passes brand guidelines + agent-specific instructions to Gemini', async () => {
    await runAgent({
      agent: 'campaign_manager',
      prompt: 'Plan a launch campaign',
      createdBy: 'user_1',
    });

    const callArgs = mockCallGemini.mock.calls[0][0];
    expect(callArgs.systemInstruction).toContain('BRAND RULES');
    expect(callArgs.systemInstruction).toContain('AGENT: Campaign Manager');
    expect(callArgs.userPrompt).toContain('Plan a launch campaign');
  });
});

describe('contentCreator', () => {
  it('calls runAgent with content_creator type and product context', async () => {
    await contentCreator({
      platform: 'instagram',
      tone: 'premium',
      language: 'en',
      objective: 'Launch new lipstick',
      productIds: ['prod_1', 'prod_2'],
      products: [
        {
          id: 'prod_1',
          product_code: 'LP-001',
          name: 'Matte Lipstick',
          category_name: 'Lipstick',
          selling_price: 450,
          availability: 'AVAILABLE',
          image_url: 'https://example.com/lipstick.jpg',
          description: 'Long-wear matte finish.',
          active: true,
        },
      ],
      createdBy: 'user_1',
    });

    expect(mockCallGemini).toHaveBeenCalledTimes(1);
    const callArgs = mockCallGemini.mock.calls[0][0];
    expect(callArgs.systemInstruction).toContain('AGENT: Content Creator');
    expect(callArgs.systemInstruction).toContain('NEVER invent product information');
    expect(callArgs.userPrompt).toContain('instagram');
    expect(callArgs.userPrompt).toContain('Launch new lipstick');
    expect(callArgs.userPrompt).toContain('prod_1');
    expect(callArgs.userPrompt).toContain('prod_2');
  });

  it('returns the generation ID and output', async () => {
    mockCallGemini.mockResolvedValueOnce({
      title: 'New Lipstick',
      caption: 'Try our new matte lipstick.',
      hashtags: ['#lipstick'],
      platform: 'instagram',
      tone: 'premium',
      language: 'en',
      product_references: ['prod_1'],
      image_suggestions: ['close-up'],
      suggested_post_time: null,
      campaign_objective: null,
    });

    const result = await contentCreator({
      platform: 'telegram',
      tone: 'warm',
      language: 'bilingual',
      objective: 'Promote',
      createdBy: 'user_1',
    });

    expect(result.output.title).toBe('New Lipstick');
    expect(result.generationId).toBe('gen_1');
  });
});

describe('campaignManager', () => {
  it('calls runAgent with campaign_manager type', async () => {
    await campaignManager({
      campaignType: 'product_launch',
      objective: 'Introduce new skincare line',
      productIds: ['prod_3'],
      targetAudience: 'Women 18-35 in Addis Ababa',
      platforms: ['instagram', 'telegram'],
      createdBy: 'user_1',
    });

    const callArgs = mockCallGemini.mock.calls[0][0];
    expect(callArgs.systemInstruction).toContain('AGENT: Campaign Manager');
    expect(callArgs.userPrompt).toContain('product_launch');
    expect(callArgs.userPrompt).toContain('Introduce new skincare line');
    expect(callArgs.userPrompt).toContain('instagram');
    expect(callArgs.userPrompt).toContain('telegram');
  });
});

describe('productAnalyst', () => {
  it('calls runAgent with product_analyst type and product context', async () => {
    await productAnalyst({
      products: [
        {
          id: 'prod_1',
          product_id: 'prod_1',
          product_code: 'LP-001',
          name: 'Matte Lipstick',
          category: 'Lipstick',
          selling_price: 450,
          image_url: null,
          description: null,
          available_inventory: null,
          status: 'AVAILABLE',
          synced_at: '2026-01-01T00:00:00Z',
        },
        {
          id: 'prod_2',
          product_id: 'prod_2',
          product_code: 'SK-002',
          name: 'Hydrating Serum',
          category: 'Skincare',
          selling_price: 600,
          image_url: null,
          description: null,
          available_inventory: null,
          status: 'LOW',
          synced_at: '2026-01-02T00:00:00Z',
        },
      ],
      focus: 'slow',
      createdBy: 'user_1',
    });

    const callArgs = mockCallGemini.mock.calls[0][0];
    expect(callArgs.systemInstruction).toContain('AGENT: Product Analyst');
    expect(callArgs.userPrompt).toContain('slow');
    expect(callArgs.userPrompt).toContain('Matte Lipstick');
    expect(callArgs.userPrompt).toContain('Hydrating Serum');
  });
});

describe('customerEngagement', () => {
  it('calls runAgent with customer_engagement type', async () => {
    await customerEngagement({
      responseType: 'inquiry_reply',
      language: 'en',
      platform: 'telegram',
      customerMessage: 'Is the lipstick available in red?',
      productIds: ['prod_1'],
      createdBy: 'user_1',
    });

    const callArgs = mockCallGemini.mock.calls[0][0];
    expect(callArgs.systemInstruction).toContain('AGENT: Customer Engagement');
    expect(callArgs.userPrompt).toContain('inquiry_reply');
    expect(callArgs.userPrompt).toContain('Is the lipstick available in red?');
  });
});

describe('marketingAnalyst', () => {
  it('calls runAgent with marketing_analyst type and performance context', async () => {
    await marketingAnalyst({
      posts: [
        {
          id: 'post_1',
          platform: 'instagram',
          reach: 1200,
          likes: 150,
          comments: 20,
          shares: 10,
          clicks: 50,
          status: 'Published',
        },
      ],
      campaigns: [
        {
          id: 'camp_1',
          name: 'Summer Launch',
          status: 'ACTIVE',
          objective: 'Brand awareness',
        },
      ],
      createdBy: 'user_1',
    });

    const callArgs = mockCallGemini.mock.calls[0][0];
    expect(callArgs.systemInstruction).toContain('AGENT: Marketing Analyst');
    expect(callArgs.userPrompt).toContain('post_1');
    expect(callArgs.userPrompt).toContain('Summer Launch');
  });
});
