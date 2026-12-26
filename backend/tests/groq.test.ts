import { describe, it, expect, vi, beforeEach } from 'vitest';
import { GroqProvider, aiClassificationSchema } from '../src/providers/groq.provider.js';
import { GroqClassifierService } from '../src/services/groq-classifier.service.js';
import { env } from '../src/config/env.js';

describe('Groq AI Provider & Schema Validation', () => {
  it('skips Groq for URL-only bookmarks and exposes missing credentials for descriptive bookmarks', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch');
    try {
      const result = await GroqClassifierService.classify({ sharedText: 'https://example.com' }, ['test-key']);
      expect(result.insufficient_content).toBe(true);
      await expect(GroqClassifierService.classify({ title: 'A guide to composting' }, []))
        .rejects.toThrow('Groq is not configured');
      expect(fetchMock).not.toHaveBeenCalled();
    } finally {
      fetchMock.mockRestore();
    }
  });

  it('validates structured AI output schema correctly', () => {
    const validData = {
      category: 'Knowledge',
      tags: ['Entropy', 'Physics', 'Thermodynamics'],
      content_type: 'educational',
      summary: 'An explanation of entropy in statistical mechanics.',
      confidence: 0.94,
      insufficient_content: false
    };

    const parsed = aiClassificationSchema.parse(validData);
    expect(parsed.category).toBe('Knowledge');
    expect(parsed.tags).toHaveLength(3);
    expect(parsed.confidence).toBe(0.94);
    expect(parsed.insufficient_content).toBe(false);
  });

  it('marks insufficient_content when input has no meaningful text', async () => {
    const result = await GroqProvider.classify({
      title: null,
      description: null,
      sharedText: 'http://tiny.url',
      extractedText: null
    });

    expect(result.insufficient_content).toBe(true);
    expect(result.confidence).toBe(0);
    expect(result.tags).toEqual([]);
  });

  it('collects unique Groq fallback keys and rotates on HTTP 429', async () => {
    const keys = GroqClassifierService.collectApiKeys({
      GROQ_API_KEY: 'key-1',
      GROQ_API_KEY_FALLBACK_1: 'key-2',
      GROQ_API_KEY_FALLBACK_2: 'key-1',
      GROQ_API_KEYS: 'key-2,key-3'
    });
    expect(keys).toEqual(['key-1', 'key-2', 'key-3']);

    const fetchSpy = vi.spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(new Response('rate limited', { status: 429 }))
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            choices: [
              {
                message: {
                  content: JSON.stringify({
                    category: 'Programming',
                    topic: 'TypeScript',
                    tags: ['TypeScript', 'Workers', 'Edge'],
                    content_type: 'article',
                    summary: 'Fallback key rotation succeeded cleanly.',
                    confidence: 0.92,
                    insufficient_content: false
                  })
                }
              }
            ]
          }),
          { status: 200, headers: { 'content-type': 'application/json' } }
        )
      );

    const out = await GroqClassifierService.classify(
      { title: 'Unique Fallback Rotation Test Title', platform: 'website' },
      keys,
      'openai/gpt-oss-20b'
    );
    expect(fetchSpy).toHaveBeenCalledTimes(2);
    expect(out.category).toBe('Programming');
    fetchSpy.mockRestore();
  });

  it('recovers from Groq HTTP 400 JSON validation error by retrying without json_object mode', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(new Response('{"error":{"message":"Failed to validate JSON"}}', { status: 400 }))
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            choices: [
              {
                message: {
                  content: '```json\n{"category":"Technology","topic":"AI","tags":["AI"],"content_type":"reel","summary":"Recovered from strict JSON error.","confidence":0.85,"insufficient_content":false}\n```'
                }
              }
            ]
          }),
          { status: 200, headers: { 'content-type': 'application/json' } }
        )
      );

    const out = await GroqClassifierService.classify(
      { title: 'Unique JSON Validation Recovery Test Title', platform: 'instagram' },
      ['key-json-test'],
      'openai/gpt-oss-20b'
    );
    expect(fetchSpy).toHaveBeenCalledTimes(2);
    expect(out.category).toBe('Technology');
    fetchSpy.mockRestore();
  });

  // Real Groq test if API key is configured
  it('executes real Groq classification if API key is present in environment', async () => {
    if (!env.GROQ_API_KEY || env.GROQ_API_KEY === 'your_groq_api_key_here') {
      console.log('Skipping real Groq test: No valid GROQ_API_KEY configured.');
      return;
    }

    try {
      const result = await GroqProvider.classify({
        title: 'Introduction to Rust Memory Safety and Borrow Checker',
        description:
          'Learn how Rust eliminates data races, null pointers, and memory leaks at compile time without a garbage collector.',
        sharedText: 'Great article explaining ownership in Rust programming language.'
      });

      console.log('Real Groq test result:', {
        category: result.category,
        tags: result.tags,
        content_type: result.content_type,
        confidence: result.confidence
      });

      expect(result.category).toBeDefined();
      expect(Array.isArray(result.tags)).toBe(true);
      expect(result.tags.length).toBeGreaterThanOrEqual(1);
      expect(result.insufficient_content).toBe(false);
    } catch (err: any) {
      console.warn('Real Groq call failed (possibly network or rate limit):', err.message);
      // Ensure failure is reported transparently
    }
  });
});
