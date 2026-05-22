"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
Object.defineProperty(exports, "__esModule", { value: true });
exports.SettingsManager = void 0;
exports.parseCodexOpenAiFallback = parseCodexOpenAiFallback;
const fs = __importStar(require("node:fs"));
const os = __importStar(require("node:os"));
const path = __importStar(require("node:path"));
const vscode = __importStar(require("vscode"));
const model_1 = require("../constant/model");
const model_2 = require("../constant/model");
const CODEX_CONFIG_PATH = path.join(os.homedir(), ".codex", "config.toml");
const CODEX_AUTH_PATH = path.join(os.homedir(), ".codex", "auth.json");
const DEFAULT_SETTINGS = {
    defaultModelType: "siliconflow",
    ui: {
        openOnStartup: true
    },
    workspaceRules: {
        enabled: true,
        filePath: ".rules",
        includeInCompletions: true
    },
    commonParams: {
        temperature: 0.7,
        maxTokens: 4096,
        contextCount: 15,
        requestTimeoutMs: 60000
    },
    siliconflow: {
        apiKey: "",
        baseUrl: "https://api.siliconflow.cn/v1",
        modelName: "deepseek-ai/DeepSeek-V3",
        apiStyle: "chat-completions"
    },
    openai: {
        apiKey: "",
        baseUrl: "https://api.openai.com/v1",
        modelName: "gpt-4o",
        apiStyle: "chat-completions"
    },
    claude: {
        apiKey: "",
        baseUrl: "https://api.anthropic.com/v1",
        modelName: "claude-3-5-sonnet-20240620",
        apiStyle: "chat-completions"
    },
    gemini: {
        apiKey: "",
        baseUrl: "https://generativelanguage.googleapis.com/v1beta",
        modelName: "gemini-2.5-pro",
        apiStyle: "chat-completions"
    }
};
function escapeRegExp(input) {
    return input.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
function readTomlString(text, key) {
    const match = text.match(new RegExp(`^${escapeRegExp(key)}\\s*=\\s*"([^"]*)"`, "m"));
    return match?.[1];
}
function readTomlBoolean(text, key) {
    const match = text.match(new RegExp(`^${escapeRegExp(key)}\\s*=\\s*(true|false)`, "m"));
    if (!match?.[1]) {
        return undefined;
    }
    return match[1] === "true";
}
function readTomlSection(text, sectionName) {
    const match = text.match(new RegExp(`\\[${escapeRegExp(sectionName)}\\]([\\s\\S]*?)(?:\\n\\[|$)`));
    return match?.[1];
}
function normalizeApiStyle(value) {
    const normalized = value?.trim().toLowerCase();
    if (!normalized) {
        return undefined;
    }
    if (normalized === "responses") {
        return "responses";
    }
    return "chat-completions";
}
function parseCodexOpenAiFallback(configToml, authJsonText) {
    let authRecord;
    if (authJsonText?.trim()) {
        try {
            authRecord = JSON.parse(authJsonText);
        }
        catch {
            authRecord = undefined;
        }
    }
    const apiKey = typeof authRecord?.OPENAI_API_KEY === "string"
        ? authRecord.OPENAI_API_KEY.trim()
        : "";
    const providerName = configToml ? readTomlString(configToml, "model_provider")?.trim() : undefined;
    const providerSection = providerName
        ? readTomlSection(configToml || "", `model_providers.${providerName}`)
        : undefined;
    const requiresOpenAiAuth = providerSection
        ? readTomlBoolean(providerSection, "requires_openai_auth")
        : undefined;
    const modelName = configToml ? readTomlString(configToml, "model")?.trim() : undefined;
    const baseUrl = providerSection ? readTomlString(providerSection, "base_url")?.trim() : undefined;
    const apiStyle = normalizeApiStyle(providerSection ? readTomlString(providerSection, "wire_api") : undefined);
    if (!apiKey && requiresOpenAiAuth) {
        return undefined;
    }
    const fallback = {
        ...(apiKey ? { apiKey } : {}),
        ...(baseUrl ? { baseUrl } : {}),
        ...(modelName ? { modelName } : {}),
        ...(apiStyle ? { apiStyle } : {})
    };
    return Object.keys(fallback).length ? fallback : undefined;
}
class SettingsManager {
    getDefaults() {
        return structuredClone(DEFAULT_SETTINGS);
    }
    getSettings() {
        const raw = this.readSettingsFromConfiguration();
        return this.mergeWithDefaults(raw);
    }
    async saveSettings(settings) {
        const validated = this.mergeWithDefaults(settings);
        await vscode.workspace
            .getConfiguration()
            .update(model_1.SETTINGS_KEY, validated, vscode.ConfigurationTarget.Global);
    }
    getProviderSettings(type) {
        return this.getSettings()[type];
    }
    getConfiguredModelType() {
        const settings = this.getSettings();
        const configured = settings.defaultModelType;
        if (this.hasUsableProviderConfig(configured, settings)) {
            return configured;
        }
        const fallback = ["siliconflow", "openai", "claude", "gemini"].find((type) => this.hasUsableProviderConfig(type, settings));
        return fallback ?? configured;
    }
    async reset() {
        const defaults = this.getDefaults();
        await this.saveSettings(defaults);
        return defaults;
    }
    async switchDefaultModel(type) {
        const next = this.getSettings();
        next.defaultModelType = type;
        await this.saveSettings(next);
        return next;
    }
    getModelOptions(settings = this.getSettings()) {
        return Object.keys(model_2.MODEL_LABELS).map((type) => ({
            type,
            label: model_2.MODEL_LABELS[type],
            modelName: settings[type].modelName
        }));
    }
    getCurrentModelLabel(settings = this.getSettings()) {
        const type = this.getConfiguredModelType();
        return `${model_2.MODEL_LABELS[type]} / ${settings[type].modelName}`;
    }
    hasUsableProviderConfig(type, settings = this.getSettings()) {
        const provider = settings[type];
        return Boolean(provider.apiKey?.trim() && provider.modelName?.trim());
    }
    readSettingsFromConfiguration() {
        const rootConfig = vscode.workspace.getConfiguration();
        const nested = rootConfig.get(model_1.SETTINGS_KEY);
        const dottedConfig = vscode.workspace.getConfiguration(model_1.SETTINGS_KEY);
        const dottedPatch = {
            defaultModelType: dottedConfig.get("defaultModelType"),
            ui: {
                openOnStartup: dottedConfig.get("ui.openOnStartup")
            },
            workspaceRules: {
                enabled: dottedConfig.get("workspaceRules.enabled"),
                filePath: dottedConfig.get("workspaceRules.filePath"),
                includeInCompletions: dottedConfig.get("workspaceRules.includeInCompletions")
            },
            commonParams: {
                temperature: dottedConfig.get("commonParams.temperature"),
                maxTokens: dottedConfig.get("commonParams.maxTokens"),
                contextCount: dottedConfig.get("commonParams.contextCount"),
                requestTimeoutMs: dottedConfig.get("commonParams.requestTimeoutMs")
            },
            siliconflow: {
                apiKey: dottedConfig.get("siliconflow.apiKey"),
                baseUrl: dottedConfig.get("siliconflow.baseUrl"),
                modelName: dottedConfig.get("siliconflow.modelName"),
                apiStyle: dottedConfig.get("siliconflow.apiStyle")
            },
            openai: {
                apiKey: dottedConfig.get("openai.apiKey"),
                baseUrl: dottedConfig.get("openai.baseUrl"),
                modelName: dottedConfig.get("openai.modelName"),
                apiStyle: dottedConfig.get("openai.apiStyle")
            },
            claude: {
                apiKey: dottedConfig.get("claude.apiKey"),
                baseUrl: dottedConfig.get("claude.baseUrl"),
                modelName: dottedConfig.get("claude.modelName"),
                apiStyle: dottedConfig.get("claude.apiStyle")
            },
            gemini: {
                apiKey: dottedConfig.get("gemini.apiKey"),
                baseUrl: dottedConfig.get("gemini.baseUrl"),
                modelName: dottedConfig.get("gemini.modelName"),
                apiStyle: dottedConfig.get("gemini.apiStyle")
            }
        };
        const merged = this.deepMerge(nested ?? {}, dottedPatch);
        return merged;
    }
    mergeWithDefaults(rawSettings) {
        const defaults = this.getDefaults();
        const source = rawSettings ?? {};
        const codexOpenAiFallback = this.readCodexOpenAiFallback();
        const configuredDefaultModelType = source.defaultModelType;
        const merged = {
            defaultModelType: configuredDefaultModelType ?? defaults.defaultModelType,
            ui: {
                ...defaults.ui,
                ...(source.ui ?? {})
            },
            workspaceRules: {
                ...defaults.workspaceRules,
                ...(source.workspaceRules ?? {})
            },
            commonParams: this.normalizeCommonParams(defaults.commonParams, source.commonParams),
            siliconflow: this.mergeProviderSettings(defaults.siliconflow, source.siliconflow),
            openai: this.mergeProviderSettings(defaults.openai, source.openai, codexOpenAiFallback),
            claude: this.mergeProviderSettings(defaults.claude, source.claude),
            gemini: this.mergeProviderSettings(defaults.gemini, source.gemini)
        };
        if (!configuredDefaultModelType && this.hasUsableProviderConfig("openai", merged)) {
            merged.defaultModelType = "openai";
        }
        return merged;
    }
    mergeProviderSettings(defaults, source, fallback) {
        return {
            ...defaults,
            ...(fallback ?? {}),
            ...this.normalizeProviderPatch(source)
        };
    }
    normalizeCommonParams(defaults, source) {
        return {
            temperature: this.normalizeNumber(source?.temperature, defaults.temperature, 0, 2),
            maxTokens: this.normalizeNumber(source?.maxTokens, defaults.maxTokens, 128, 32768, true),
            contextCount: this.normalizeNumber(source?.contextCount, defaults.contextCount, 1, 50, true),
            requestTimeoutMs: this.normalizeNumber(source?.requestTimeoutMs, defaults.requestTimeoutMs, 5000, 300000, true)
        };
    }
    normalizeProviderPatch(source) {
        if (!source) {
            return {};
        }
        const patch = {};
        if (typeof source.apiKey === "string" && source.apiKey.trim()) {
            patch.apiKey = source.apiKey.trim();
        }
        if (typeof source.baseUrl === "string" && source.baseUrl.trim()) {
            patch.baseUrl = source.baseUrl.trim();
        }
        if (typeof source.modelName === "string" && source.modelName.trim()) {
            patch.modelName = source.modelName.trim();
        }
        if (source.apiStyle === "chat-completions" || source.apiStyle === "responses") {
            patch.apiStyle = source.apiStyle;
        }
        return patch;
    }
    readCodexOpenAiFallback() {
        try {
            const configToml = fs.existsSync(CODEX_CONFIG_PATH)
                ? fs.readFileSync(CODEX_CONFIG_PATH, "utf8")
                : undefined;
            const authJsonText = fs.existsSync(CODEX_AUTH_PATH)
                ? fs.readFileSync(CODEX_AUTH_PATH, "utf8")
                : undefined;
            return parseCodexOpenAiFallback(configToml, authJsonText);
        }
        catch {
            return undefined;
        }
    }
    deepMerge(base, patch) {
        const result = this.clonePlain(base);
        for (const [key, value] of Object.entries(patch)) {
            if (value === undefined) {
                continue;
            }
            if (value &&
                typeof value === "object" &&
                !Array.isArray(value) &&
                result[key] &&
                typeof result[key] === "object" &&
                !Array.isArray(result[key])) {
                result[key] = this.deepMerge(result[key], value);
                continue;
            }
            result[key] = value;
        }
        return result;
    }
    clonePlain(value) {
        return JSON.parse(JSON.stringify(value));
    }
    normalizeNumber(value, fallback, min, max, integerOnly = false) {
        if (typeof value !== "number" || !Number.isFinite(value)) {
            return fallback;
        }
        if (value < min || value > max) {
            return fallback;
        }
        return integerOnly ? Math.trunc(value) : value;
    }
}
exports.SettingsManager = SettingsManager;
//# sourceMappingURL=settings.js.map