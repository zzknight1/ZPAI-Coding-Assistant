import * as vscode from "vscode";
import {
  CHAT_SECONDARY_VIEW_ID
} from "./constant/model";
import { SettingsManager } from "./config/settings";
import { ModelManager } from "./core/model-manager";
import { AgentExecutionManager } from "./core/agent-execution-manager";
import { AgentTaskRunner } from "./core/agent-task-runner";
import { ProjectIndexManager } from "./core/project-index-manager";
import { ThreadStore } from "./core/thread-store";
import { WorkspaceContextManager } from "./core/workspace-context-manager";
import { WorkspaceRulesManager } from "./core/workspace-rules-manager";
import { WorkspaceVerificationRunner } from "./core/workspace-verification-runner";
import { registerCommands } from "./command/register-commands";
import { ChatWebviewProvider } from "./ui/chat-webview";
import { ChatSessionController } from "./ui/chat-session-controller";
import { ConfigPanel } from "./ui/config-panel";
import { getCodeCompletion } from "./features/code-completion";
import { buildCompletionContext } from "./utils/editor-utils";
import { openPreferredChatView } from "./utils/chat-open";

export async function activate(context: vscode.ExtensionContext): Promise<void> {
  const settingsManager = new SettingsManager();
  const modelManager = new ModelManager(settingsManager);
  const workspaceContextManager = new WorkspaceContextManager();
  const workspaceRulesManager = new WorkspaceRulesManager(settingsManager);
  const threadStore = new ThreadStore(context);
  const projectIndexManager = new ProjectIndexManager(workspaceContextManager);
  const agentExecutionManager = new AgentExecutionManager();
  const verificationRunner = new WorkspaceVerificationRunner(workspaceContextManager);
  const agentTaskRunner = new AgentTaskRunner(
    modelManager,
    workspaceContextManager,
    agentExecutionManager,
    verificationRunner
  );
  const chatSession = new ChatSessionController(
    modelManager,
    workspaceRulesManager,
    workspaceContextManager,
    threadStore,
    projectIndexManager,
    agentExecutionManager,
    agentTaskRunner
  );

  let configPanel!: ConfigPanel;

  const onSettingsChanged = async () => {
    await chatSession.onSettingsChanged();
  };

  const revealChatPanel = async () => {
    await openPreferredChatView();
  };

  configPanel = new ConfigPanel(
    context.extensionUri,
    settingsManager,
    modelManager,
    onSettingsChanged
  );

  const secondaryChatProvider = new ChatWebviewProvider(
    context.extensionUri,
    CHAT_SECONDARY_VIEW_ID,
    chatSession,
    () => configPanel.show(),
    revealChatPanel
  );

  context.subscriptions.push(
    vscode.window.registerWebviewViewProvider(
      CHAT_SECONDARY_VIEW_ID,
      secondaryChatProvider
    ),
    {
      dispose: () => {
        secondaryChatProvider.dispose();
      }
    }
  );

  registerCommands(context, {
    chatSession,
    configPanel,
    modelManager,
    workspaceContextManager,
    workspaceRulesManager,
    revealChatPanel
  });

  context.subscriptions.push(
    vscode.languages.registerInlineCompletionItemProvider({ pattern: "**" }, {
      provideInlineCompletionItems: async (document, position) => {
        try {
          const context = buildCompletionContext(document, position);
          if (workspaceRulesManager.includeInCompletions()) {
            context.projectRules = await workspaceRulesManager.readRules();
          }
          const completion = await getCodeCompletion(modelManager, context);
          if (!completion.trim()) {
            return [];
          }

          return [
            {
              insertText: completion,
              range: new vscode.Range(position, position)
            }
          ];
        } catch {
          return [];
        }
      }
    })
  );

  context.subscriptions.push(
    vscode.workspace.onDidChangeConfiguration(async (event) => {
      if (event.affectsConfiguration("multiModelAi")) {
        await onSettingsChanged();
      }
    })
  );

  if (settingsManager.getSettings().ui.openOnStartup) {
    void revealChatPanel();
  }
}

export function deactivate(): void {}
