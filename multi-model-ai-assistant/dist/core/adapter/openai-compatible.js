"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.OpenAiCompatibleAdapter = void 0;
const base_model_1 = require("../base-model");
const model_1 = require("../../constant/model");
const stream_parse_1 = require("../../utils/stream-parse");
class OpenAiCompatibleAdapter extends base_model_1.BaseModel {
    constructor(config) {
        super(config);
    }
    async chatCompletion(messages) {
        if (this.shouldUseResponsesApi()) {
            return this.chatCompletionWithResponses(messages);
        }
        const response = await this.request({
            model: this.config.modelName,
            messages,
            temperature: this.config.commonParams.temperature,
            max_tokens: this.config.commonParams.maxTokens
        });
        return response.choices?.[0]?.message?.content ?? "";
    }
    async *streamChat(messages) {
        if (this.shouldUseResponsesApi()) {
            yield* this.streamResponses(messages);
            return;
        }
        const response = await fetch(this.buildUrl("/chat/completions"), {
            method: "POST",
            headers: this.buildHeaders(),
            body: JSON.stringify({
                model: this.config.modelName,
                messages,
                temperature: this.config.commonParams.temperature,
                max_tokens: this.config.commonParams.maxTokens,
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
                const payload = event.data;
                if (!payload || payload === "[DONE]") {
                    continue;
                }
                const json = JSON.parse(payload);
                const delta = json.choices?.[0]?.delta?.content ?? "";
                if (delta) {
                    yield delta;
                }
            }
        }
    }
    async codeComplete(context) {
        if (this.shouldUseResponsesApi()) {
            const response = await this.requestResponses({
                model: this.config.modelName,
                temperature: 0.2,
                max_output_tokens: 512,
                input: this.buildResponsesInput([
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
                            context.workspaceSummary
                                ? `Workspace Summary:\n${context.workspaceSummary}`
                                : "",
                            context.threadContext
                                ? `Thread Context:\n${context.threadContext}`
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
                ])
            });
            return this.extractResponsesText(response).trim();
        }
        const response = await this.request({
            model: this.config.modelName,
            temperature: 0.2,
            max_tokens: 512,
            messages: [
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
            ]
        });
        return (response.choices?.[0]?.message?.content ?? "").trim();
    }
    async healthCheck() {
        const result = await this.chatCompletion([
            { role: "user", content: "请仅回复：pong" }
        ]);
        return result.trim();
    }
    async request(payload) {
        const response = await this.fetchWithTimeout(this.buildUrl("/chat/completions"), {
            method: "POST",
            headers: this.buildHeaders(),
            body: JSON.stringify(payload)
        });
        if (!response.ok) {
            const message = await response.text();
            throw new Error(message || `请求失败：${response.status}`);
        }
        return response.json();
    }
    async chatCompletionWithResponses(messages) {
        const response = await this.requestResponses({
            model: this.config.modelName,
            temperature: this.config.commonParams.temperature,
            max_output_tokens: this.config.commonParams.maxTokens,
            input: this.buildResponsesInput(messages)
        });
        return this.extractResponsesText(response);
    }
    async *streamResponses(messages) {
        const response = await fetch(this.buildUrl("/responses"), {
            method: "POST",
            headers: this.buildHeaders(),
            body: JSON.stringify({
                model: this.config.modelName,
                temperature: this.config.commonParams.temperature,
                max_output_tokens: this.config.commonParams.maxTokens,
                input: this.buildResponsesInput(messages),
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
                if (!event.data || event.data === "[DONE]") {
                    continue;
                }
                const payload = JSON.parse(event.data);
                const delta = payload.delta ??
                    payload.output_text ??
                    payload?.item?.content?.[0]?.text ??
                    payload?.item?.delta?.text ??
                    "";
                if (typeof delta === "string" && delta) {
                    yield delta;
                }
            }
        }
    }
    async requestResponses(payload) {
        const response = await this.fetchWithTimeout(this.buildUrl("/responses"), {
            method: "POST",
            headers: this.buildHeaders(),
            body: JSON.stringify(payload)
        });
        if (!response.ok) {
            const message = await response.text();
            throw new Error(message || `请求失败：${response.status}`);
        }
        return response.json();
    }
    buildResponsesInput(messages) {
        return messages.map((message) => ({
            role: message.role === "assistant" ? "assistant" : message.role === "system" ? "system" : "user",
            content: [
                {
                    type: "input_text",
                    text: message.content
                }
            ]
        }));
    }
    extractResponsesText(response) {
        if (typeof response?.output_text === "string" && response.output_text) {
            return response.output_text;
        }
        const output = Array.isArray(response?.output) ? response.output : [];
        return output
            .flatMap((item) => Array.isArray(item?.content) ? item.content : [])
            .map((part) => part?.text ?? "")
            .join("");
    }
    shouldUseResponsesApi() {
        return this.config.apiStyle === "responses";
    }
    buildHeaders() {
        return {
            "Content-Type": "application/json",
            Authorization: `Bearer ${this.config.apiKey}`
        };
    }
    buildUrl(pathname) {
        const base = (this.config.baseUrl || "").replace(/\/+$/, "");
        return `${base}${pathname}`;
    }
    async fetchWithTimeout(url, init) {
        try {
            return await fetch(url, {
                ...init,
                signal: AbortSignal.timeout(this.config.commonParams.requestTimeoutMs)
            });
        }
        catch (error) {
            if (this.isTimeoutError(error)) {
                throw new Error(`请求超时：${this.config.commonParams.requestTimeoutMs}ms 内未收到 ${this.config.type} 响应，请检查网络、模型可用性，或把超时时间调大。`);
            }
            throw error;
        }
    }
    isTimeoutError(error) {
        if (!(error instanceof Error)) {
            return false;
        }
        return error.name === "TimeoutError"
            || /aborted due to timeout/i.test(error.message);
    }
}
exports.OpenAiCompatibleAdapter = OpenAiCompatibleAdapter;
//# sourceMappingURL=openai-compatible.js.map