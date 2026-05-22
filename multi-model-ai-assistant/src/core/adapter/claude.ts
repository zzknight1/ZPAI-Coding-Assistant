import { BaseModel } from "../base-model";
import {
  ChatMessage,
  CompletionContext,
  ProviderRuntimeConfig
} from "../../types";
import { COMPLETION_SYSTEM_PROMPT } from "../../constant/model";
import { extractSseEvents } from "../../utils/stream-parse";

export class ClaudeAdapter extends BaseModel {
  public constructor(config: ProviderRuntimeConfig) {
    super(config);
  }

  public async chatCompletion(messages: ChatMessage[]): Promise<string> {
    const system = messages
      .filter((message) => message.role === "system")
      .map((message) => message.content)
      .join("\n\n");

    const response = await this.request({
      model: this.config.modelName,
      max_tokens: this.config.commonParams.maxTokens,
      temperature: this.config.commonParams.temperature,
      system: system || undefined,
      messages: this.toAnthropicMessages(messages)
    });

    return (response.content || [])
      .map((item: any) => ("text" in item ? item.text : ""))
      .join("");
  }

  public async *streamChat(messages: ChatMessage[]): AsyncIterable<string> {
    const system = messages
      .filter((message) => message.role === "system")
      .map((message) => message.content)
      .join("\n\n");

    const response = await fetch(this.buildUrl("/messages"), {
      method: "POST",
      headers: this.buildHeaders(),
      body: JSON.stringify({
        model: this.config.modelName,
        max_tokens: this.config.commonParams.maxTokens,
        temperature: this.config.commonParams.temperature,
        system: system || undefined,
        messages: this.toAnthropicMessages(messages),
        stream: true
      }),
      signal: AbortSignal.timeout(this.config.commonParams.requestTimeoutMs)
    });

    if (!response.ok || !response.body) {
      const message = await response.text();
      throw new Error(message || `请求失败：${response.status}`);
    }

    const reader = response.body.getReader();
    const decoder = new TextDecoder("utf-8");
    let buffer = "";

    while (true) {
      const { value, done } = await reader.read();
      if (done) {
        break;
      }

      buffer += decoder.decode(value, { stream: true });
      const parsed = extractSseEvents(buffer);
      buffer = parsed.rest;

      for (const event of parsed.events) {
        if (!event.data) {
          continue;
        }

        const payload = JSON.parse(event.data);
        if (event.event === "content_block_delta" && payload.delta?.type === "text_delta") {
          yield payload.delta.text;
        }
      }
    }
  }

  public async codeComplete(context: CompletionContext): Promise<string> {
    const response = await this.chatCompletion([
      {
        role: "system",
        content: COMPLETION_SYSTEM_PROMPT
      },
      {
        role: "user",
        content: [
          context.projectRules
            ? `Project Rules:\n${context.projectRules}`
            : "",
          `Language: ${context.language || "plaintext"}`,
          context.filePath ? `File: ${context.filePath}` : "",
          "Prefix:",
          context.prefix,
          "Suffix:",
          context.suffix
        ]
          .filter(Boolean)
          .join("\n")
      }
    ]);

    return response.trim();
  }

  public async healthCheck(): Promise<string> {
    const result = await this.chatCompletion([
      { role: "user", content: "请仅回复：pong" }
    ]);
    return result.trim();
  }

  private async request(payload: Record<string, unknown>): Promise<any> {
    const response = await fetch(this.buildUrl("/messages"), {
      method: "POST",
      headers: this.buildHeaders(),
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(this.config.commonParams.requestTimeoutMs)
    });

    if (!response.ok) {
      const message = await response.text();
      throw new Error(message || `请求失败：${response.status}`);
    }

    return response.json();
  }

  private buildHeaders(): Record<string, string> {
    return {
      "Content-Type": "application/json",
      "x-api-key": this.config.apiKey,
      "anthropic-version": "2023-06-01"
    };
  }

  private buildUrl(pathname: string): string {
    const base = (this.config.baseUrl || "").replace(/\/+$/, "");
    return `${base}${pathname}`;
  }

  private toAnthropicMessages(messages: ChatMessage[]): Array<Record<string, string>> {
    return messages
      .filter((message) => message.role !== "system")
      .map((message) => ({
        role: message.role === "assistant" ? "assistant" : "user",
        content: message.content
      }));
  }
}
