"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.GeminiAdapter = void 0;
const base_model_1 = require("../base-model");
const model_1 = require("../../constant/model");
const stream_parse_1 = require("../../utils/stream-parse");
class GeminiAdapter extends base_model_1.BaseModel {
    constructor(config) {
        super(config);
    }
    async chatCompletion(messages) {
        const response = await this.request({
            contents: this.buildContents(messages),
            systemInstruction: this.buildSystemInstruction(messages)
        });
        return this.extractText(response);
    }
    async *streamChat(messages) {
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
            const parsed = (0, stream_parse_1.extractSseEvents)(buffer);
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
    async codeComplete(context) {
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
                parts: [{ text: model_1.COMPLETION_SYSTEM_PROMPT }]
            }
        });
        return this.extractText(response).trim();
    }
    async healthCheck() {
        const result = await this.chatCompletion([
            { role: "user", content: "请仅回复：pong" }
        ]);
        return result.trim();
    }
    buildSystemInstruction(messages) {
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
    buildContents(messages) {
        return messages
            .filter((message) => message.role !== "system")
            .map((message) => ({
            role: message.role === "assistant" ? "model" : "user",
            parts: [{ text: message.content }]
        }));
    }
    async request(payload) {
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
    extractText(response) {
        const parts = response?.candidates?.[0]?.content?.parts;
        if (!Array.isArray(parts)) {
            return "";
        }
        return parts
            .map((part) => part?.text ?? "")
            .join("");
    }
    buildHeaders() {
        return {
            "Content-Type": "application/json"
        };
    }
    buildUrl(action) {
        const base = (this.config.baseUrl || "").replace(/\/+$/, "");
        return `${base}/models/${this.config.modelName}${action}?key=${encodeURIComponent(this.config.apiKey)}`;
    }
    buildStreamUrl() {
        const base = (this.config.baseUrl || "").replace(/\/+$/, "");
        return `${base}/models/${this.config.modelName}:streamGenerateContent?alt=sse&key=${encodeURIComponent(this.config.apiKey)}`;
    }
}
exports.GeminiAdapter = GeminiAdapter;
//# sourceMappingURL=gemini.js.map