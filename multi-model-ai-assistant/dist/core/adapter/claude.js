"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.ClaudeAdapter = void 0;
const base_model_1 = require("../base-model");
const model_1 = require("../../constant/model");
const stream_parse_1 = require("../../utils/stream-parse");
class ClaudeAdapter extends base_model_1.BaseModel {
    constructor(config) {
        super(config);
    }
    async chatCompletion(messages) {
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
            .map((item) => ("text" in item ? item.text : ""))
            .join("");
    }
    async *streamChat(messages) {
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
            const parsed = (0, stream_parse_1.extractSseEvents)(buffer);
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
    async codeComplete(context) {
        const response = await this.chatCompletion([
            {
                role: "system",
                content: model_1.COMPLETION_SYSTEM_PROMPT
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
    async healthCheck() {
        const result = await this.chatCompletion([
            { role: "user", content: "请仅回复：pong" }
        ]);
        return result.trim();
    }
    async request(payload) {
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
    buildHeaders() {
        return {
            "Content-Type": "application/json",
            "x-api-key": this.config.apiKey,
            "anthropic-version": "2023-06-01"
        };
    }
    buildUrl(pathname) {
        const base = (this.config.baseUrl || "").replace(/\/+$/, "");
        return `${base}${pathname}`;
    }
    toAnthropicMessages(messages) {
        return messages
            .filter((message) => message.role !== "system")
            .map((message) => ({
            role: message.role === "assistant" ? "assistant" : "user",
            content: message.content
        }));
    }
}
exports.ClaudeAdapter = ClaudeAdapter;
//# sourceMappingURL=claude.js.map