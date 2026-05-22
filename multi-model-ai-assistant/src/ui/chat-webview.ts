import * as vscode from "vscode";
import {
  CHAT_SECONDARY_VIEW_ID,
  SECONDARY_CHAT_CONTAINER_ID
} from "../constant/model";
import { ModelType } from "../types";
import { insertCodeAtCursor } from "../utils/editor-utils";
import { loadHtmlTemplate } from "./html-loader";
import { ChatSessionController } from "./chat-session-controller";

export class ChatWebviewProvider implements vscode.WebviewViewProvider {
  private view?: vscode.WebviewView;
  private viewReadyPromise: Promise<void>;
  private resolveViewReady!: () => void;

  public constructor(
    private readonly extensionUri: vscode.Uri,
    private readonly viewId: string,
    private readonly sessionController: ChatSessionController,
    private readonly openSettings: () => void,
    private readonly revealChat: () => Promise<void>
  ) {
    this.viewReadyPromise = new Promise<void>((resolve) => {
      this.resolveViewReady = resolve;
    });
  }

  public resolveWebviewView(
    webviewView: vscode.WebviewView
  ): void | Thenable<void> {
    this.view = webviewView;
    webviewView.webview.options = {
      enableScripts: true,
      localResourceRoots: [vscode.Uri.joinPath(this.extensionUri, "media")]
    };
    webviewView.webview.html = loadHtmlTemplate(
      this.extensionUri,
      "media/chat.html",
      webviewView.webview
    );
    webviewView.webview.onDidReceiveMessage(
      async (message) => this.handleMessage(message),
      undefined
    );
    this.sessionController.registerBridge({
      id: this.viewId,
      postMessage: (message) => webviewView.webview.postMessage(message)
    });
    this.resolveViewReady();
  }

  public dispose(): void {
    this.sessionController.unregisterBridge(this.viewId);
  }

  public async reveal(): Promise<void> {
    await vscode.commands.executeCommand(
      `workbench.view.extension.${SECONDARY_CHAT_CONTAINER_ID}`
    );
    await this.viewReadyPromise;
    this.view?.show?.(true);
    this.sessionController.registerBridge({
      id: this.viewId,
      postMessage: (message) => this.view?.webview.postMessage(message) ?? Promise.resolve(false)
    });
  }

  private async handleMessage(message: any): Promise<void> {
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
          await this.sessionController.switchModel(message.payload?.modelType as ModelType);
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
          await insertCodeAtCursor(message.payload?.code ?? "");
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
    } catch (error) {
      await this.sessionController.postError(
        error instanceof Error ? error.message : String(error)
      );
    }
  }
}
