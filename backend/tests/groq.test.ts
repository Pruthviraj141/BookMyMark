import { afterEach, describe, expect, it, vi } from 'vitest';
import { GroqClassifierService } from '../src/services/groq-classifier.service.js';

function groqReply(summary: string, category = 'Knowledge', tags: string[] = []) {
  return Response.json({
    choices: [{ message: { content: JSON.stringify({ summary, category, tags }) } }]
  });
}

afterEach(() => vi.restoreAllMocks());

describe('Groq bookmark summaries', () => {
  it('skips Groq when a saved link has only a generic title and URL', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch');
    const result = await GroqClassifierService.classify({
      title: 'Instagram Reel', sharedText: 'https://instagram.com/reel/demo/'
    }, []);
    expect(result.insufficient_content).toBe(true);
    await expect(GroqClassifierService.classify({ title: 'A guide to composting' }, []))
      .rejects.toThrow('Groq is not configured');
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('sends a single bounded caption and reuses the result for duplicate evidence', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      groqReply('Separate mint from basil to prevent mint from crowding it out.', 'Lifestyle', ['#Mint', 'mint', 'Gardening'])
    );
    const caption = 'Separating mint and basil keeps them healthy. ' + 'Balcony garden advice. '.repeat(80);
    const context = {
      title: 'Separating mint and basil',
      description: caption,
      extractedText: caption,
      sharedText: 'https://instagram.com/reel/gardening/',
      platform: 'instagram'
    };
    const result = await GroqClassifierService.classify(context, 'test-key');
    expect(result.summary).toBe('Separate mint from basil to prevent mint from crowding it out.');
    expect(result.tags).toEqual(['mint', 'gardening']);
    expect(result.content_type).toBe('reel');
    const request = JSON.parse(fetchMock.mock.calls[0][1]!.body as string);
    expect(request.messages[1].content).toBe(caption.slice(0, 600).trim());
    expect(request.max_completion_tokens).toBe(160);
    expect(request.messages[0].content.length).toBeLessThan(420);
    expect(await GroqClassifierService.classify(context, 'test-key')).toEqual(result);
    expect(fetchMock).toHaveBeenCalledOnce();
  });

  it('rotates past an explicit quota rejection, then skips that key during cooldown', async () => {
    const keys = GroqClassifierService.collectApiKeys({
      GROQ_API_KEY: 'key-1', GROQ_API_KEY_FALLBACK_1: 'key-2', GROQ_API_KEYS: ' key-2,key-3'
    });
    expect(keys).toEqual(['key-1', 'key-2', 'key-3']);
    const fetchMock = vi.spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(new Response(null, { status: 429 }))
      .mockResolvedValueOnce(groqReply('Use native plants for a low-maintenance yard.'))
      .mockResolvedValueOnce(groqReply('Attract bees by planting flowers at different heights.'));
    await GroqClassifierService.classify({ title: 'Native plant gardening' }, keys);
    await GroqClassifierService.classify({ title: 'Pollinator planting ideas' }, keys);
    expect(fetchMock.mock.calls.map(([, options]) => new Headers(options?.headers).get('Authorization')))
      .toEqual(['Bearer key-1', 'Bearer key-2', 'Bearer key-2']);
  });

  it.each([
    ['invalid JSON', () => Response.json({ choices: [{ message: { content: '{' } }] })],
    ['a server error', () => new Response(null, { status: 500 })],
    ['a timed-out request', () => { throw new DOMException('Timed out', 'TimeoutError'); }]
  ])('does not generate a second answer after %s', async (label, response) => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation(async () => response());
    await expect(GroqClassifierService.classify({ title: 'Plants and soil during ' + label }, ['first', 'second']))
      .rejects.toThrow();
    expect(fetchMock).toHaveBeenCalledOnce();
  });
});
