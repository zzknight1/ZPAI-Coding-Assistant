"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.ModelManager = void 0;
const model_1 = require("../constant/model");
const claude_1 = require("./adapter/claude");
const gemini_1 = require("./adapter/gemini");
const openai_1 = require("./adapter/openai");
const siliconflow_1 = require("./adapter/siliconflow");
class ModelManager {
    settingsManager;
    instances = new Map();
    constructor(settingsManager) {
        this.settingsManager = settingsManager;
    }
    getSettings() {
        return this.settingsManager.getSettings();
    }
    getCurrentModelType() {
        return this.settingsManager.getConfiguredModelType();
    }
    getCurrentModelLabel() {
        const settings = this.getSettings();
        const type = this.getCurrentModelType();
        return `${model_1.MODEL_LABELS[type]} / ${settings[type].modelName}`;
    }
    getModelOptions() {
        return this.settingsManager.getModelOptions();
    }
    getContextWindowMessages(messages) {
        const settings = this.getSettings();
        const max = settings.commonParams.contextCount;
        return messages.slice(-max);
    }
    getCurrentModel() {
        return this.getModel(this.getCurrentModelType());
    }
    getModel(type) {
        const settings = this.getSettings();
        const runtimeConfig = this.buildRuntimeConfig(type, settings);
        const cached = this.instances.get(type);
        if (cached) {
            cached.setConfig(runtimeConfig);
            return cached;
        }
        const next = this.createAdapter(runtimeConfig);
        this.instances.set(type, next);
        return next;
    }
    async switchModel(type) {
        await this.settingsManager.switchDefaultModel(type);
    }
    async chat(messages) {
        return this.getCurrentModel().chatCompletion(messages);
    }
    async streamChat(messages, callbacks) {
        const model = this.getCurrentModel();
        let content = "";
        callbacks?.onStart?.();
        for await (const chunk of model.streamChat(messages)) {
            content += chunk;
            callbacks?.onChunk?.(chunk);
        }
        callbacks?.onComplete?.(content);
        return content;
    }
    async codeComplete(context) {
        return this.getCurrentModel().codeComplete(context);
    }
    async healthCheck(type) {
        return (type ? this.getModel(type) : this.getCurrentModel()).healthCheck();
    }
    validateModelConfig(type = this.getCurrentModelType()) {
        const settings = this.getSettings();
        const provider = settings[type];
        if (!provider.apiKey?.trim()) {
            return `${model_1.MODEL_LABELS[type]} 未配置 API Key。`;
        }
        if (!provider.modelName?.trim()) {
            return `${model_1.MODEL_LABELS[type]} 未配置模型名称。`;
        }
        if (!provider.baseUrl?.trim()) {
            return `${model_1.MODEL_LABELS[type]} 未配置接口地址。`;
        }
        return undefined;
    }
    buildRuntimeConfig(type, settings) {
        return {
            type,
            commonParams: settings.commonParams,
            ...settings[type]
        };
    }
    createAdapter(config) {
        switch (config.type) {
            case "siliconflow":
                return new siliconflow_1.SiliconFlowAdapter(config);
            case "openai":
                return new openai_1.OpenAiAdapter(config);
            case "claude":
                return new claude_1.ClaudeAdapter(config);
            case "gemini":
                return new gemini_1.GeminiAdapter(config);
            default:
                throw new Error(`Unsupported model type: ${String(config.type)}`);
        }
    }
}
exports.ModelManager = ModelManager;
//# sourceMappingURL=model-manager.js.map