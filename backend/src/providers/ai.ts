/**
 * AI provider abstraction. Select with AI_PROVIDER=anthropic|openai|demo.
 * Keys are read only on the server — never sent to the browser.
 */
import { config } from '../config.js';
import { HttpError } from '../utils/errors.js';

export interface ChatMessage {
  role: 'user' | 'assistant';
  content: string;
}

export interface AIProvider {
  name: string;
  complete(system: string, messages: ChatMessage[], maxTokens?: number): Promise<string>;
}

class AnthropicProvider implements AIProvider {
  name = 'anthropic';
  async complete(system: string, messages: ChatMessage[], maxTokens = 1024): Promise<string> {
    const res = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-api-key': config.ai.anthropicKey,
        'anthropic-version': '2023-06-01',
      },
      body: JSON.stringify({ model: config.ai.anthropicModel, max_tokens: maxTokens, system, messages }),
      signal: AbortSignal.timeout(60000),
    });
    const body: any = await res.json().catch(() => ({}));
    if (!res.ok) throw new HttpError(502, `AI provider error: ${body?.error?.message ?? res.status}`, 'PROVIDER_ERROR');
    return (body.content ?? []).filter((b: any) => b.type === 'text').map((b: any) => b.text).join('\n').trim();
  }
}

class OpenAIProvider implements AIProvider {
  name = 'openai';
  async complete(system: string, messages: ChatMessage[], maxTokens = 1024): Promise<string> {
    const res = await fetch(`${config.ai.openaiBaseUrl.replace(/\/$/, '')}/chat/completions`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${config.ai.openaiKey}` },
      body: JSON.stringify({ model: config.ai.openaiModel, max_tokens: maxTokens, messages: [{ role: 'system', content: system }, ...messages] }),
      signal: AbortSignal.timeout(60000),
    });
    const body: any = await res.json().catch(() => ({}));
    if (!res.ok) throw new HttpError(502, `AI provider error: ${body?.error?.message ?? res.status}`, 'PROVIDER_ERROR');
    return (body.choices?.[0]?.message?.content ?? '').trim();
  }
}

/** Returns the configured LLM provider, or null in demo mode. */
export function getAIProvider(): AIProvider | null {
  if (config.ai.provider === 'anthropic' && config.ai.anthropicKey) return new AnthropicProvider();
  if (config.ai.provider === 'openai' && config.ai.openaiKey) return new OpenAIProvider();
  return null;
}
