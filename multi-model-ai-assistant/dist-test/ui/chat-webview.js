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
exports.ChatWebviewProvider = void 0;
const vscode = __importStar(require("vscode"));
const model_1 = require("../constant/model");
const editor_utils_1 = require("../utils/editor-utils");
const html_loader_1 = require("./html-loader");
class ChatWebviewProvider {
    extensionUri;
    viewId;
    sessionController;
    openSettings;
    revealChat;
    view;
    viewReadyPromise;
    resolveViewReady;
    constructor(extensionUri, viewId, sessionController, openSettings, revealChat) {
        this.extensionUri = extensionUri;
        this.viewId = viewId;
        this.sessionController = sessionController;
        this.openSettings = openSettings;
        this.revealChat = revealChat;
        this.viewReadyPromise = new Promise((resolve) => {
            this.resolveViewReady = resolve;
        });
    }
    resolveWebviewView(webviewView) {
        this.view = webviewView;
        webviewView.webview.options = {
            enableScripts: true,
            localResourceRoots: [vscode.Uri.joinPath(this.extensionUri, "media")]
        };
        webviewView.webview.html = (0, html_loader_1.loadHtmlTemplate)(this.extensionUri, "media/chat.html", webviewView.webview);
        webviewView.webview.onDidReceiveMessage(async (message) => this.handleMessage(message), undefined);
        this.sessionController.registerBridge({
            id: this.viewId,
            postMessage: (message) => webviewView.webview.postMessage(message)
        });
        this.resolveViewReady();
    }
    dispose() {
        this.sessionController.unregisterBridge(this.viewId);
    }
    async reveal() {
        await vscode.commands.executeCommand(`workbench.view.extension.${model_1.SECONDARY_CHAT_CONTAINER_ID}`);
        await this.viewReadyPromise;
        this.view?.show?.(true);
        this.sessionController.registerBridge({
            id: this.viewId,
            postMessage: (message) => this.view?.webview.postMessage(message) ?? Promise.resolve(false)
        });
    }
    async handleMessage(message) {
        try {
            switch (message.type) {
                case "ready":
                    this.sessionController.registerBridge({
                        id: this.viewId,
                        postMessage: (payload) => this.view?.webview.postMessage(payload) ?? Promise.resolve(false)
                    });
                    return;
                case "send-message":
                    await this.sessionController.sendPrompt(message.payload?.text ?? "");
                    return;
                case "clear-chat":
                    await this.sessionController.clearChat();
                    return;
                case "new-chat":
                    await this.sessionController.newChat();
                    return;
                case "open-settings":
                    this.openSettings();
                    return;
                case "switch-model":
                    await this.sessionController.switchModel(message.payload?.modelType);
                    return;
                case "switch-agent-mode":
                    await this.sessionController.setAgentMode(message.payload?.mode ?? "chat");
                    return;
                case "remove-thread-context":
                    await this.sessionController.removeThreadContext(message.payload?.id ?? "");
                    return;
                case "clear-thread-context":
                    await this.sessionController.clearThreadContext();
                    return;
                case "switch-thread":
                    await this.sessionController.switchThread(message.payload?.threadId ?? "");
                    return;
                case "delete-thread":
                    await this.sessionController.deleteThread(message.payload?.threadId ?? "");
                    return;
                case "undo-message":
                    await this.sessionController.undoMessage(message.payload?.messageId ?? "");
                    return;
                case "insert-code":
                    await (0, editor_utils_1.insertCodeAtCursor)(message.payload?.code ?? "");
                    await this.sessionController.postInfo("代码已插入编辑器");
                    return;
                case "confirm-execution":
                    await this.sessionController.confirmPendingExecution();
                    return;
                case "discard-execution":
                    await this.sessionController.discardPendingExecution();
                    return;
                case "reveal-chat":
                    await this.revealChat();
                    return;
                case "run-command":
                    if (typeof message.payload?.command === "string") {
                        await vscode.commands.executeCommand(message.payload.command);
                    }
                    return;
                default:
                    return;
            }
        }
        catch (error) {
            await this.sessionController.postError(error instanceof Error ? error.message : String(error));
        }
    }
}
exports.ChatWebviewProvider = ChatWebviewProvider;
//# sourceMappingURL=chat-webview.js.map