import { ChatMessage, CompletionContext, ProviderRuntimeConfig } from "../types";

export abstract class BaseModel {
  protected config: ProviderRuntimeConfig;

  public constructor(config: ProviderRuntimeConfig) {
    this.config = config;
  }

  public setConfig(options: ProviderRuntimeConfig): void {
    this.config = options;
  }

  public getModelName(): string {
    return this.config.modelName;
  }

  public getProviderType(): string {
    return this.config.type;
  }

  public abstract chatCompletion(messages: ChatMessage[]): Promise<string>;

  public abstract streamChat(messages: ChatMessage[]): AsyncIterable<string>;

  public abstract codeComplete(context: CompletionContext): Promise<string>;

  public abstract healthCheck(): Promise<string>;
}
