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
exports.ConfigPanel = void 0;
const vscode = __importStar(require("vscode"));
const html_loader_1 = require("./html-loader");
class ConfigPanel {
    extensionUri;
    settingsManager;
    modelManager;
    onSettingsChanged;
    panel;
    constructor(extensionUri, settingsManager, modelManager, onSettingsChanged) {
        this.extensionUri = extensionUri;
        this.settingsManager = settingsManager;
        this.modelManager = modelManager;
        this.onSettingsChanged = onSettingsChanged;
    }
    show() {
        if (this.panel) {
            this.panel.reveal(vscode.ViewColumn.One);
            void this.bootstrap();
            return;
        }
        this.panel = vscode.window.createWebviewPanel("multiModelAi.settings", "ZLModel AI 设置", vscode.ViewColumn.One, {
            enableScripts: true,
            retainContextWhenHidden: true
        });
        this.panel.webview.html = (0, html_loader_1.loadHtmlTemplate)(this.extensionUri, "media/config.html", this.panel.webview);
        this.panel.webview.onDidReceiveMessage(async (message) => this.handleMessage(message), undefined);
        this.panel.onDidDispose(() => {
            this.panel = undefined;
        });
        void this.bootstrap();
    }
    async bootstrap() {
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
    async handleMessage(message) {
        if (!this.panel) {
            return;
        }
        try {
            switch (message.type) {
                case "ready":
                    await this.bootstrap();
                    return;
                case "save-settings": {
                    const settings = message.payload?.settings;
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
                    const settings = message.payload?.settings;
                    const modelType = message.payload?.modelType;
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
        }
        catch (error) {
            this.panel.webview.postMessage({
                type: "error",
                payload: {
                    message: error instanceof Error ? error.message : String(error)
                }
            });
        }
    }
}
exports.ConfigPanel = ConfigPanel;
//# sourceMappingURL=config-panel.js.map