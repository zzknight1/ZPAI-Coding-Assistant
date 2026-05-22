import * as vscode from "vscode";
import { SettingsManager } from "../config/settings";
import { ModelManager } from "../core/model-manager";
import { MultiModelAiSettings, ModelType } from "../types";
import { loadHtmlTemplate } from "./html-loader";

export class ConfigPanel {
  private panel: vscode.WebviewPanel | undefined;

  public constructor(
    private readonly extensionUri: vscode.Uri,
    private readonly settingsManager: SettingsManager,
    private readonly modelManager: ModelManager,
    private readonly onSettingsChanged: () => Promise<void>
  ) {}

  public show(): void {
    if (this.panel) {
      this.panel.reveal(vscode.ViewColumn.One);
      void this.bootstrap();
      return;
    }

    this.panel = vscode.window.createWebviewPanel(
      "multiModelAi.settings",
      "ZLModel AI 设置",
      vscode.ViewColumn.One,
      {
        enableScripts: true,
        retainContextWhenHidden: true
      }
    );

    this.panel.webview.html = loadHtmlTemplate(
      this.extensionUri,
      "media/config.html",
      this.panel.webview
    );

    this.panel.webview.onDidReceiveMessage(
      async (message) => this.handleMessage(message),
      undefined
    );

    this.panel.onDidDispose(() => {
      this.panel = undefined;
    });

    void this.bootstrap();
  }

  private async bootstrap(): Promise<void> {
    if (!this.panel) {
      return;
    }

    this.panel.webview.postMessage({
      type: "bootstrap",
      payload: {
        settings: this.settingsManager.getSettings()
      }
    });
  }

  private async handleMessage(message: any): Promise<void> {
    if (!this.panel) {
      return;
    }

    try {
      switch (message.type) {
        case "ready":
          await this.bootstrap();
          return;
        case "save-settings": {
          const settings = message.payload?.settings as MultiModelAiSettings;
          await this.settingsManager.saveSettings(settings);
          await this.onSettingsChanged();
          this.panel.webview.postMessage({
            type: "saved",
            payload: {
              message: "配置已保存并生效",
              settings: this.settingsManager.getSettings()
            }
          });
          return;
        }
        case "reset-settings": {
          const defaults = await this.settingsManager.reset();
          await this.onSettingsChanged();
          this.panel.webview.postMessage({
            type: "reset",
            payload: { settings: defaults }
          });
          return;
        }
        case "test-connection": {
          const settings = message.payload?.settings as MultiModelAiSettings;
          const modelType = message.payload?.modelType as ModelType;
          await this.settingsManager.saveSettings(settings);
          await this.onSettingsChanged();
          const pong = await this.modelManager.healthCheck(modelType);
          const success = pong.toLowerCase().includes("pong");
          this.panel.webview.postMessage({
            type: "test-result",
            payload: {
              modelType,
              success,
              message: success
                ? `${this.modelManager.getModelOptions().find((item) => item.type === modelType)?.label || modelType} 连通性测试成功：${pong}`
                : `${this.modelManager.getModelOptions().find((item) => item.type === modelType)?.label || modelType} 返回异常：${pong}`
            }
          });
          return;
        }
        default:
          return;
      }
    } catch (error) {
      this.panel.webview.postMessage({
        type: "error",
        payload: {
          message: error instanceof Error ? error.message : String(error)
        }
      });
    }
  }
}
