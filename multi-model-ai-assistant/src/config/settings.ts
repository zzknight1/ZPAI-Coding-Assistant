import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import * as vscode from "vscode";
import { SETTINGS_KEY } from "../constant/model";
import {
  CommonParams,
  ModelOption,
  ModelType,
  MultiModelAiSettings,
  ProviderSettings
} from "../types";
import { MODEL_LABELS } from "../constant/model";

type DeepPartial<T> = {
  [K in keyof T]?: T[K] extends object ? DeepPartial<T[K]> : T[K];
};

const CODEX_CONFIG_PATH = path.join(os.homedir(), ".codex", "config.toml");
const CODEX_AUTH_PATH = path.join(os.homedir(), ".codex", "auth.json");

const DEFAULT_SETTINGS: MultiModelAiSettings = {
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

function escapeRegExp(input: string): string {
  return input.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function readTomlString(text: string, key: string): string | undefined {
  const match = text.match(new RegExp(`^${escapeRegExp(key)}\\s*=\\s*"([^"]*)"`, "m"));
  return match?.[1];
}

function readTomlBoolean(text: string, key: string): boolean | undefined {
  const match = text.match(new RegExp(`^${escapeRegExp(key)}\\s*=\\s*(true|false)`, "m"));
  if (!match?.[1]) {
    return undefined;
  }

  return match[1] === "true";
}

function readTomlSection(text: string, sectionName: string): string | undefined {
  const match = text.match(
    new RegExp(`\\[${escapeRegExp(sectionName)}\\]([\\s\\S]*?)(?:\\n\\[|$)`)
  );
  return match?.[1];
}

function normalizeApiStyle(
  value?: string
): ProviderSettings["apiStyle"] | undefined {
  const normalized = value?.trim().toLowerCase();
  if (!normalized) {
    return undefined;
  }

  if (normalized === "responses") {
    return "responses";
  }

  return "chat-completions";
}

export function parseCodexOpenAiFallback(
  configToml?: string,
  authJsonText?: string
): Partial<ProviderSettings> | undefined {
  let authRecord: Record<string, unknown> | undefined;

  if (authJsonText?.trim()) {
    try {
      authRecord = JSON.parse(authJsonText) as Record<string, unknown>;
    } catch {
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
  const apiStyle = normalizeApiStyle(
    providerSection ? readTomlString(providerSection, "wire_api") : undefined
  );

  if (!apiKey && requiresOpenAiAuth) {
    return undefined;
  }

  const fallback: Partial<ProviderSettings> = {
    ...(apiKey ? { apiKey } : {}),
    ...(baseUrl ? { baseUrl } : {}),
    ...(modelName ? { modelName } : {}),
    ...(apiStyle ? { apiStyle } : {})
  };

  return Object.keys(fallback).length ? fallback : undefined;
}

export class SettingsManager {
  public getDefaults(): MultiModelAiSettings {
    return structuredClone(DEFAULT_SETTINGS);
  }

  public getSettings(): MultiModelAiSettings {
    const raw = this.readSettingsFromConfiguration();
    return this.mergeWithDefaults(raw);
  }

  public async saveSettings(settings: MultiModelAiSettings): Promise<void> {
    const validated = this.mergeWithDefaults(settings);
    await vscode.workspace
      .getConfiguration()
      .update(SETTINGS_KEY, validated, vscode.ConfigurationTarget.Global);
  }

  public getProviderSettings(type: ModelType) {
    return this.getSettings()[type];
  }

  public getConfiguredModelType(): ModelType {
    const settings = this.getSettings();
    const configured = settings.defaultModelType;
    if (this.hasUsableProviderConfig(configured, settings)) {
      return configured;
    }

    const fallback = (["siliconflow", "openai", "claude", "gemini"] as ModelType[]).find(
      (type) => this.hasUsableProviderConfig(type, settings)
    );

    return fallback ?? configured;
  }

  public async reset(): Promise<MultiModelAiSettings> {
    const defaults = this.getDefaults();
    await this.saveSettings(defaults);
    return defaults;
  }

  public async switchDefaultModel(type: ModelType): Promise<MultiModelAiSettings> {
    const next = this.getSettings();
    next.defaultModelType = type;
    await this.saveSettings(next);
    return next;
  }

  public getModelOptions(settings = this.getSettings()): ModelOption[] {
    return (Object.keys(MODEL_LABELS) as ModelType[]).map((type) => ({
      type,
      label: MODEL_LABELS[type],
      modelName: settings[type].modelName
    }));
  }

  public getCurrentModelLabel(settings = this.getSettings()): string {
    const type = this.getConfiguredModelType();
    return `${MODEL_LABELS[type]} / ${settings[type].modelName}`;
  }

  public hasUsableProviderConfig(
    type: ModelType,
    settings = this.getSettings()
  ): boolean {
    const provider = settings[type];
    return Boolean(provider.apiKey?.trim() && provider.modelName?.trim());
  }

  private readSettingsFromConfiguration(): DeepPartial<MultiModelAiSettings> | undefined {
    const rootConfig = vscode.workspace.getConfiguration();
    const nested = rootConfig.get<DeepPartial<MultiModelAiSettings>>(SETTINGS_KEY);
    const dottedConfig = vscode.workspace.getConfiguration(SETTINGS_KEY);
    const dottedPatch: DeepPartial<MultiModelAiSettings> = {
      defaultModelType: dottedConfig.get<ModelType>("defaultModelType"),
      ui: {
        openOnStartup: dottedConfig.get<boolean | undefined>("ui.openOnStartup")
      },
      workspaceRules: {
        enabled: dottedConfig.get<boolean | undefined>("workspaceRules.enabled"),
        filePath: dottedConfig.get<string | undefined>("workspaceRules.filePath"),
        includeInCompletions: dottedConfig.get<boolean | undefined>(
          "workspaceRules.includeInCompletions"
        )
      },
      commonParams: {
        temperature: dottedConfig.get<number | undefined>("commonParams.temperature"),
        maxTokens: dottedConfig.get<number | undefined>("commonParams.maxTokens"),
        contextCount: dottedConfig.get<number | undefined>("commonParams.contextCount"),
        requestTimeoutMs: dottedConfig.get<number | undefined>("commonParams.requestTimeoutMs")
      },
      siliconflow: {
        apiKey: dottedConfig.get<string | undefined>("siliconflow.apiKey"),
        baseUrl: dottedConfig.get<string | undefined>("siliconflow.baseUrl"),
        modelName: dottedConfig.get<string | undefined>("siliconflow.modelName"),
        apiStyle: dottedConfig.get<"chat-completions" | "responses" | undefined>("siliconflow.apiStyle")
      },
      openai: {
        apiKey: dottedConfig.get<string | undefined>("openai.apiKey"),
        baseUrl: dottedConfig.get<string | undefined>("openai.baseUrl"),
        modelName: dottedConfig.get<string | undefined>("openai.modelName"),
        apiStyle: dottedConfig.get<"chat-completions" | "responses" | undefined>("openai.apiStyle")
      },
      claude: {
        apiKey: dottedConfig.get<string | undefined>("claude.apiKey"),
        baseUrl: dottedConfig.get<string | undefined>("claude.baseUrl"),
        modelName: dottedConfig.get<string | undefined>("claude.modelName"),
        apiStyle: dottedConfig.get<"chat-completions" | "responses" | undefined>("claude.apiStyle")
      },
      gemini: {
        apiKey: dottedConfig.get<string | undefined>("gemini.apiKey"),
        baseUrl: dottedConfig.get<string | undefined>("gemini.baseUrl"),
        modelName: dottedConfig.get<string | undefined>("gemini.modelName"),
        apiStyle: dottedConfig.get<"chat-completions" | "responses" | undefined>("gemini.apiStyle")
      }
    };

    const merged = this.deepMerge(
      nested ?? {},
      dottedPatch
    );

    return merged;
  }

  private mergeWithDefaults(
    rawSettings: DeepPartial<MultiModelAiSettings> | undefined
  ): MultiModelAiSettings {
    const defaults = this.getDefaults();
    const source = rawSettings ?? {};
    const codexOpenAiFallback = this.readCodexOpenAiFallback();
    const configuredDefaultModelType = source.defaultModelType as ModelType | undefined;

    const merged: MultiModelAiSettings = {
      defaultModelType: configuredDefaultModelType ?? defaults.defaultModelType,
      ui: {
        ...defaults.ui,
        ...(source.ui ?? {})
      },
      workspaceRules: {
        ...defaults.workspaceRules,
        ...(source.workspaceRules ?? {})
      },
      commonParams: this.normalizeCommonParams(
        defaults.commonParams,
        source.commonParams
      ),
      siliconflow: this.mergeProviderSettings(defaults.siliconflow, source.siliconflow),
      openai: this.mergeProviderSettings(
        defaults.openai,
        source.openai,
        codexOpenAiFallback
      ),
      claude: this.mergeProviderSettings(defaults.claude, source.claude),
      gemini: this.mergeProviderSettings(defaults.gemini, source.gemini)
    };

    if (!configuredDefaultModelType && this.hasUsableProviderConfig("openai", merged)) {
      merged.defaultModelType = "openai";
    }

    return merged;
  }

  private mergeProviderSettings(
    defaults: ProviderSettings,
    source: DeepPartial<ProviderSettings> | undefined,
    fallback?: Partial<ProviderSettings>
  ): ProviderSettings {
    return {
      ...defaults,
      ...(fallback ?? {}),
      ...this.normalizeProviderPatch(source)
    };
  }

  private normalizeCommonParams(
    defaults: CommonParams,
    source: DeepPartial<CommonParams> | undefined
  ): CommonParams {
    return {
      temperature: this.normalizeNumber(
        source?.temperature,
        defaults.temperature,
        0,
        2
      ),
      maxTokens: this.normalizeNumber(
        source?.maxTokens,
        defaults.maxTokens,
        128,
        32768,
        true
      ),
      contextCount: this.normalizeNumber(
        source?.contextCount,
        defaults.contextCount,
        1,
        50,
        true
      ),
      requestTimeoutMs: this.normalizeNumber(
        source?.requestTimeoutMs,
        defaults.requestTimeoutMs,
        5000,
        300000,
        true
      )
    };
  }

  private normalizeProviderPatch(
    source: DeepPartial<ProviderSettings> | undefined
  ): Partial<ProviderSettings> {
    if (!source) {
      return {};
    }

    const patch: Partial<ProviderSettings> = {};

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

  private readCodexOpenAiFallback(): Partial<ProviderSettings> | undefined {
    try {
      const configToml = fs.existsSync(CODEX_CONFIG_PATH)
        ? fs.readFileSync(CODEX_CONFIG_PATH, "utf8")
        : undefined;
      const authJsonText = fs.existsSync(CODEX_AUTH_PATH)
        ? fs.readFileSync(CODEX_AUTH_PATH, "utf8")
        : undefined;

      return parseCodexOpenAiFallback(configToml, authJsonText);
    } catch {
      return undefined;
    }
  }

  private deepMerge<T extends Record<string, any>>(
    base: T,
    patch: Partial<T>
  ): T {
    const result: Record<string, any> = this.clonePlain(base);

    for (const [key, value] of Object.entries(patch)) {
      if (value === undefined) {
        continue;
      }

      if (
        value &&
        typeof value === "object" &&
        !Array.isArray(value) &&
        result[key] &&
        typeof result[key] === "object" &&
        !Array.isArray(result[key])
      ) {
        result[key] = this.deepMerge(result[key], value);
        continue;
      }

      result[key] = value;
    }

    return result as T;
  }

  private clonePlain<T>(value: T): T {
    return JSON.parse(JSON.stringify(value)) as T;
  }

  private normalizeNumber(
    value: unknown,
    fallback: number,
    min: number,
    max: number,
    integerOnly = false
  ): number {
    if (typeof value !== "number" || !Number.isFinite(value)) {
      return fallback;
    }

    if (value < min || value > max) {
      return fallback;
    }

    return integerOnly ? Math.trunc(value) : value;
  }
}
