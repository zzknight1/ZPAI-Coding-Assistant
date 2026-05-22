import { MODEL_LABELS } from "../constant/model";
import { SettingsManager } from "../config/settings";
import {
  ChatMessage,
  CompletionContext,
  ModelType,
  MultiModelAiSettings,
  ProviderRuntimeConfig,
  StreamCallbacks
} from "../types";
import { BaseModel } from "./base-model";
import { ClaudeAdapter } from "./adapter/claude";
import { GeminiAdapter } from "./adapter/gemini";
import { OpenAiAdapter } from "./adapter/openai";
import { SiliconFlowAdapter } from "./adapter/siliconflow";

export class ModelManager {
  private readonly settingsManager: SettingsManager;
  private instances = new Map<ModelType, BaseModel>();

  public constructor(settingsManager: SettingsManager) {
    this.settingsManager = settingsManager;
  }

  public getSettings(): MultiModelAiSettings {
    return this.settingsManager.getSettings();
  }

  public getCurrentModelType(): ModelType {
    return this.settingsManager.getConfiguredModelType();
  }

  public getCurrentModelLabel(): string {
    const settings = this.getSettings();
    const type = this.getCurrentModelType();
    return `${MODEL_LABELS[type]} / ${settings[type].modelName}`;
  }

  public getModelOptions() {
    return this.settingsManager.getModelOptions();
  }

  public getContextWindowMessages(messages: ChatMessage[]): ChatMessage[] {
    const settings = this.getSettings();
    const max = settings.commonParams.contextCount;
    return messages.slice(-max);
  }

  public getCurrentModel(): BaseModel {
    return this.getModel(this.getCurrentModelType());
  }

  public getModel(type: ModelType): BaseModel {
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

  public async switchModel(type: ModelType): Promise<void> {
    await this.settingsManager.switchDefaultModel(type);
  }

  public async chat(messages: ChatMessage[]): Promise<string> {
    return this.getCurrentModel().chatCompletion(messages);
  }

  public async streamChat(
    messages: ChatMessage[],
    callbacks?: StreamCallbacks
  ): Promise<string> {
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

  public async codeComplete(context: CompletionContext): Promise<string> {
    return this.getCurrentModel().codeComplete(context);
  }

  public async healthCheck(type?: ModelType): Promise<string> {
    return (type ? this.getModel(type) : this.getCurrentModel()).healthCheck();
  }

  public validateModelConfig(type = this.getCurrentModelType()): string | undefined {
    const settings = this.getSettings();
    const provider = settings[type];

    if (!provider.apiKey?.trim()) {
      return `${MODEL_LABELS[type]} 未配置 API Key。`;
    }

    if (!provider.modelName?.trim()) {
      return `${MODEL_LABELS[type]} 未配置模型名称。`;
    }

    if (!provider.baseUrl?.trim()) {
      return `${MODEL_LABELS[type]} 未配置接口地址。`;
    }

    return undefined;
  }

  private buildRuntimeConfig(
    type: ModelType,
    settings: MultiModelAiSettings
  ): ProviderRuntimeConfig {
    return {
      type,
      commonParams: settings.commonParams,
      ...settings[type]
    };
  }

  private createAdapter(config: ProviderRuntimeConfig): BaseModel {
    switch (config.type) {
      case "siliconflow":
        return new SiliconFlowAdapter(config);
      case "openai":
        return new OpenAiAdapter(config);
      case "claude":
        return new ClaudeAdapter(config);
      case "gemini":
        return new GeminiAdapter(config);
      default:
        throw new Error(`Unsupported model type: ${String(config.type)}`);
    }
  }
}
