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
exports.activate = activate;
exports.deactivate = deactivate;
const vscode = __importStar(require("vscode"));
const model_1 = require("./constant/model");
const settings_1 = require("./config/settings");
const model_manager_1 = require("./core/model-manager");
const agent_execution_manager_1 = require("./core/agent-execution-manager");
const agent_task_runner_1 = require("./core/agent-task-runner");
const project_index_manager_1 = require("./core/project-index-manager");
const thread_store_1 = require("./core/thread-store");
const workspace_context_manager_1 = require("./core/workspace-context-manager");
const workspace_rules_manager_1 = require("./core/workspace-rules-manager");
const workspace_verification_runner_1 = require("./core/workspace-verification-runner");
const register_commands_1 = require("./command/register-commands");
const chat_webview_1 = require("./ui/chat-webview");
const chat_session_controller_1 = require("./ui/chat-session-controller");
const config_panel_1 = require("./ui/config-panel");
const code_completion_1 = require("./features/code-completion");
const editor_utils_1 = require("./utils/editor-utils");
const chat_open_1 = require("./utils/chat-open");
async function activate(context) {
    const settingsManager = new settings_1.SettingsManager();
    const modelManager = new model_manager_1.ModelManager(settingsManager);
    const workspaceContextManager = new workspace_context_manager_1.WorkspaceContextManager();
    const workspaceRulesManager = new workspace_rules_manager_1.WorkspaceRulesManager(settingsManager);
    const threadStore = new thread_store_1.ThreadStore(context);
    const projectIndexManager = new project_index_manager_1.ProjectIndexManager(workspaceContextManager);
    const agentExecutionManager = new agent_execution_manager_1.AgentExecutionManager();
    const verificationRunner = new workspace_verification_runner_1.WorkspaceVerificationRunner(workspaceContextManager);
    const agentTaskRunner = new agent_task_runner_1.AgentTaskRunner(modelManager, workspaceContextManager, agentExecutionManager, verificationRunner);
    const chatSession = new chat_session_controller_1.ChatSessionController(modelManager, workspaceRulesManager, workspaceContextManager, threadStore, projectIndexManager, agentExecutionManager, agentTaskRunner);
    let configPanel;
    const onSettingsChanged = async () => {
        await chatSession.onSettingsChanged();
    };
    const revealChatPanel = async () => {
        await (0, chat_open_1.openPreferredChatView)();
    };
    configPanel = new config_panel_1.ConfigPanel(context.extensionUri, settingsManager, modelManager, onSettingsChanged);
    const secondaryChatProvider = new chat_webview_1.ChatWebviewProvider(context.extensionUri, model_1.CHAT_SECONDARY_VIEW_ID, chatSession, () => configPanel.show(), revealChatPanel);
    context.subscriptions.push(vscode.window.registerWebviewViewProvider(model_1.CHAT_SECONDARY_VIEW_ID, secondaryChatProvider), {
        dispose: () => {
            secondaryChatProvider.dispose();
        }
    });
    (0, register_commands_1.registerCommands)(context, {
        chatSession,
        configPanel,
        modelManager,
        workspaceContextManager,
        workspaceRulesManager,
        revealChatPanel
    });
    context.subscriptions.push(vscode.languages.registerInlineCompletionItemProvider({ pattern: "**" }, {
        provideInlineCompletionItems: async (document, position) => {
            try {
                const context = (0, editor_utils_1.buildCompletionContext)(document, position);
                if (workspaceRulesManager.includeInCompletions()) {
                    context.projectRules = await workspaceRulesManager.readRules();
                }
                const completion = await (0, code_completion_1.getCodeCompletion)(modelManager, context);
                if (!completion.trim()) {
                    return [];
                }
                return [
                    {
                        insertText: completion,
                        range: new vscode.Range(position, position)
                    }
                ];
            }
            catch {
                return [];
            }
        }
    }));
    context.subscriptions.push(vscode.workspace.onDidChangeConfiguration(async (event) => {
        if (event.affectsConfiguration("multiModelAi")) {
            await onSettingsChanged();
        }
    }));
    if (settingsManager.getSettings().ui.openOnStartup) {
        void revealChatPanel();
    }
}
function deactivate() { }
//# sourceMappingURL=extension.js.map