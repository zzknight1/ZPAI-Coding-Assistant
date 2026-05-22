import { BaseModel } from "../base-model";
import {
  ChatMessage,
  CompletionContext,
  ProviderRuntimeConfig
} from "../../types";
import { COMPLETION_SYSTEM_PROMPT } from "../../constant/model";
import { extractSseEvents } from "../../utils/stream-parse";

export class GeminiAdapter extends BaseModel {
  public constructor(config: ProviderRuntimeConfig) {
    super(config);
  }

  public async chatCompletion(messages: ChatMessage[]): Promise<string> {
    const response = await this.request({
      contents: this.buildContents(messages),
      systemInstruction: this.buildSystemInstruction(messages)
    });
    return this.extractText(response);
  }

  public async *streamChat(messages: ChatMessage[]): AsyncIterable<string> {
    const response = await fetch(this.buildStreamUrl(), {
      method: "POST",
      headers: this.buildHeaders(),
      body: JSON.stringify({
        contents: this.buildContents(messages),
        systemInstruction: this.buildSystemInstruction(messages)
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
        const text = this.extractText(payload);
        if (text) {
          yield text;
        }
      }
    }
  }

  public async codeComplete(context: CompletionContext): Promise<string> {
    const response = await this.request({
      contents: [
        {
          role: "user",
          parts: [
            {
              text: [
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
          ]
        }
      ],
      systemInstruction: {
        parts: [{ text: COMPLETION_SYSTEM_PROMPT }]
      }
    });

    return this.extractText(response).trim();
  }

  public async healthCheck(): Promise<string> {
    const result = await this.chatCompletion([
      { role: "user", content: "请仅回复：pong" }
    ]);
    return result.trim();
  }

  private buildSystemInstruction(messages: ChatMessage[]): Record<string, unknown> | undefined {
    const content = messages
      .filter((message) => message.role === "system")
      .map((message) => message.content)
      .join("\n\n");

    if (!content) {
      return undefined;
    }

    return {
      parts: [{ text: content }]
    };
  }

  private buildContents(messages: ChatMessage[]): Array<Record<string, unknown>> {
    return messages
      .filter((message) => message.role !== "system")
      .map((message) => ({
        role: message.role === "assistant" ? "model" : "user",
        parts: [{ text: message.content }]
      }));
  }

  private async request(payload: Record<string, unknown>): Promise<any> {
    const response = await fetch(this.buildUrl(":generateContent"), {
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

  private extractText(response: any): string {
    const parts = response?.candidates?.[0]?.content?.parts;
    if (!Array.isArray(parts)) {
      return "";
    }

    return parts
      .map((part: any) => part?.text ?? "")
      .join("");
  }

  private buildHeaders(): Record<string, string> {
    return {
      "Content-Type": "application/json"
    };
  }

  private buildUrl(action: string): string {
    const base = (this.config.baseUrl || "").replace(/\/+$/, "");
    return `${base}/models/${this.config.modelName}${action}?key=${encodeURIComponent(this.config.apiKey)}`;
  }

  private buildStreamUrl(): string {
    const base = (this.config.baseUrl || "").replace(/\/+$/, "");
    return `${base}/models/${this.config.modelName}:streamGenerateContent?alt=sse&key=${encodeURIComponent(this.config.apiKey)}`;
  }
}
