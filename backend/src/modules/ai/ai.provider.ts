import { env } from "../../config/env";
import { AppError } from "../../utils/apiResponse";

export interface AiChatMessageParam {
  role: "system" | "user" | "assistant";
  content: string;
}

export interface AiCompletionRequest {
  messages: AiChatMessageParam[];
  model?: string;
  temperature?: number;
  maxTokens?: number;
  timeoutMs?: number;
}

export interface AiCompletionResult {
  provider: string;
  model: string;
  content: string;
  promptTokens: number;
  completionTokens: number;
  totalTokens: number;
  latencyMs: number;
  usedFallback?: boolean;
}

export interface AiChatProviderAdapter {
  readonly providerName: string;
  isConfigured?(): boolean;
  completeChat(input: AiCompletionRequest): Promise<AiCompletionResult>;
}

async function callOpenAiCompatibleEndpoint(params: {
  baseUrl: string;
  apiKey: string;
  providerName: string;
  model: string;
  messages: AiChatMessageParam[];
  temperature: number;
  maxTokens: number;
  timeoutMs: number;
}): Promise<AiCompletionResult> {
  const endpoint = `${params.baseUrl.replace(/\/+$/, "")}/chat/completions`;
  const startedAt = Date.now();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), params.timeoutMs);

  try {
    const response = await fetch(endpoint, {
      method: "POST",
      signal: controller.signal,
      headers: {
        "Content-Type": "application/json",
        ...(params.apiKey ? { Authorization: `Bearer ${params.apiKey}` } : {}),
      },
      body: JSON.stringify({
        model: params.model,
        messages: params.messages,
        temperature: params.temperature,
        max_tokens: params.maxTokens,
      }),
    });

    const json = (await response.json().catch(() => ({}))) as {
      model?: string;
      choices?: Array<{ message?: { content?: string } }>;
      usage?: { prompt_tokens?: number; completion_tokens?: number; total_tokens?: number };
      error?: { message?: string; code?: string };
    };

    if (!response.ok) {
      const msg = json.error?.message || `AI provider HTTP ${response.status}`;
      const status = response.status === 429 || response.status >= 500 ? 502 : 400;
      throw new AppError(`AI provider request failed: ${msg}`, status);
    }

    const content = json.choices?.[0]?.message?.content?.trim();
    if (!content) {
      throw new AppError("AI provider returned an empty response", 502);
    }

    return {
      provider: params.providerName,
      model: json.model ?? params.model,
      content,
      promptTokens: json.usage?.prompt_tokens ?? 0,
      completionTokens: json.usage?.completion_tokens ?? 0,
      totalTokens: json.usage?.total_tokens ?? 0,
      latencyMs: Date.now() - startedAt,
    };
  } catch (err) {
    if (err instanceof Error && err.name === "AbortError") {
      throw new AppError("AI provider request timed out", 504);
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

function hasConfiguredApiKey(key: string): boolean {
  return Boolean(
    key &&
      !key.includes("REPLACE_WITH") &&
      !key.includes("YOUR_OPENAI") &&
      !key.includes("YOUR_GROQ")
  );
}

export class OpenAiCompatibleAiProvider implements AiChatProviderAdapter {
  public readonly providerName = env.AI_PROVIDER;

  isConfigured(): boolean {
    const primaryConfigured = hasConfiguredApiKey(env.AI_API_KEY);
    const localConfigured = env.AI_PROVIDER === "local" && Boolean(env.AI_BASE_URL);
    const fallbackConfigured = Boolean(
      env.AI_FALLBACK_API_KEY && env.AI_FALLBACK_BASE_URL && env.AI_FALLBACK_MODEL
    );
    return primaryConfigured || localConfigured || fallbackConfigured;
  }

  async completeChat(input: AiCompletionRequest): Promise<AiCompletionResult> {
    const primaryConfigured = hasConfiguredApiKey(env.AI_API_KEY);
    const localConfigured = env.AI_PROVIDER === "local" && Boolean(env.AI_BASE_URL);
    const fallbackConfigured = Boolean(
      env.AI_FALLBACK_API_KEY && env.AI_FALLBACK_BASE_URL && env.AI_FALLBACK_MODEL
    );

    if (!primaryConfigured && !localConfigured && !fallbackConfigured) {
      throw new AppError(
        "AI provider is not configured. Configure GROQ_API_KEY (or AI_API_KEY for another compatible provider) in the backend environment.",
        503
      );
    }

    const temperature = input.temperature ?? env.AI_TEMPERATURE;
    const maxTokens = input.maxTokens ?? env.AI_MAX_TOKENS;
    const timeoutMs = input.timeoutMs ?? env.AI_TIMEOUT_MS;
    const model = input.model ?? env.AI_MODEL;

    let lastError: unknown = null;
    if (primaryConfigured || localConfigured) {
      for (let attempt = 0; attempt <= env.AI_MAX_RETRIES; attempt += 1) {
        try {
          return await callOpenAiCompatibleEndpoint({
            baseUrl: env.AI_BASE_URL,
            apiKey: env.AI_API_KEY,
            providerName: env.AI_PROVIDER,
            model,
            messages: input.messages,
            temperature,
            maxTokens,
            timeoutMs,
          });
        } catch (err) {
          lastError = err;
          // Retry only transient 502 / 504 errors
          if (!(err instanceof AppError) || (err.statusCode !== 502 && err.statusCode !== 504)) {
            break;
          }
        }
      }
    }

    if (fallbackConfigured) {
      const fallbackResult = await callOpenAiCompatibleEndpoint({
        baseUrl: env.AI_FALLBACK_BASE_URL,
        apiKey: env.AI_FALLBACK_API_KEY,
        providerName: `${env.AI_PROVIDER}_fallback`,
        model: env.AI_FALLBACK_MODEL,
        messages: input.messages,
        temperature,
        maxTokens,
        timeoutMs,
      });
      return { ...fallbackResult, usedFallback: true };
    }

    throw lastError instanceof Error
      ? lastError
      : new AppError("AI provider request failed after retries", 502);
  }
}

let customAiProviderOverride: AiChatProviderAdapter | null = null;

export function setAiProviderAdapter(adapter: AiChatProviderAdapter | null) {
  customAiProviderOverride = adapter;
}

export function getAiProviderAdapter(): AiChatProviderAdapter {
  if (customAiProviderOverride) return customAiProviderOverride;
  return new OpenAiCompatibleAiProvider();
}
