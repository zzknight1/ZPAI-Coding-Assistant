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
exports.registerCommands = registerCommands;
const vscode = __importStar(require("vscode"));
const editor_utils_1 = require("../utils/editor-utils");
const code_explain_1 = require("../features/code-explain");
const code_refactor_1 = require("../features/code-refactor");
const comment_gen_1 = require("../features/comment-gen");
const test_gen_1 = require("../features/test-gen");
const code_fix_1 = require("../features/code-fix");
const code_generate_1 = require("../features/code-generate");
const project_scaffold_1 = require("../features/project-scaffold");
const project_plan_1 = require("../features/project-plan");
const code_review_1 = require("../features/code-review");
const api_doc_gen_1 = require("../features/api-doc-gen");
const perf_analysis_1 = require("../features/perf-analysis");
const security_audit_1 = require("../features/security-audit");
const batch_operations_1 = require("../features/batch-operations");
const git_integration_1 = require("../features/git-integration");
const response_utils_1 = require("../utils/response-utils");
const prompt_builder_1 = require("../utils/prompt-builder");
const chat_open_1 = require("../utils/chat-open");
async function withSelectedCode(action) {
    const editor = (0, editor_utils_1.getActiveEditorOrThrow)();
    const selected = (0, editor_utils_1.getSelectedCode)(editor);
    if (!selected.code.trim()) {
        throw new Error("请先选中代码。");
    }
    return action(selected);
}
async function withSelectionOrActiveFile(action) {
    const editor = (0, editor_utils_1.getActiveEditorOrThrow)();
    if (!editor.selection.isEmpty) {
        return withSelectedCode(action);
    }
    const fileContext = (0, editor_utils_1.getActiveFileContext)();
    if (!fileContext.content.trim()) {
        throw new Error("请先打开包含代码的文件。");
    }
    return action({
        code: fileContext.content,
        language: fileContext.language,
        filePath: fileContext.filePath
    });
}
async function showFeatureResult(title, result, revealChatPanel) {
    const parsed = (0, response_utils_1.parseResponseContent)(result.response);
    const applyText = parsed.primaryCode ?? result.response;
    const answer = await vscode.window.showInformationMessage(`${title} 已完成`, "插入到当前光标", "替换当前选区", "发送到聊天面板");
    if (answer === "插入到当前光标") {
        await (0, editor_utils_1.insertCodeAtCursor)(applyText);
        return;
    }
    if (answer === "替换当前选区") {
        await (0, editor_utils_1.replaceSelection)(applyText);
        return;
    }
    if (answer === "发送到聊天面板") {
        await revealChatPanel();
    }
}
function registerCommands(context, deps) {
    const { chatSession, configPanel, modelManager, workspaceContextManager, workspaceRulesManager, revealChatPanel } = deps;
    const register = (command, callback) => {
        context.subscriptions.push(vscode.commands.registerCommand(command, callback));
    };
    const ensureActiveModelConfigured = () => {
        const error = modelManager.validateModelConfig();
        if (error) {
            throw new Error(`${error} 请先在 ZLModel AI 设置中完成配置。`);
        }
    };
    const buildInvocationContext = async () => ({
        projectRules: await workspaceRulesManager.readRules(),
        workspaceSummary: chatSession.getWorkspaceSummaryPrompt(),
        threadContext: chatSession.getThreadContextPrompt()
    });
    register("multiModelAi.openChatPanel", async () => {
        await revealChatPanel();
    });
    register("multiModelAi.openSetting", () => {
        configPanel.show();
    });
    register("multiModelAi.switchModel", async () => {
        const picked = await vscode.window.showQuickPick(modelManager.getModelOptions().map((item) => ({
            label: item.label,
            description: item.modelName,
            modelType: item.type
        })), {
            title: "切换 AI 模型"
        });
        if (!picked) {
            return;
        }
        await modelManager.switchModel(picked.modelType);
        await chatSession.onSettingsChanged();
        vscode.window.showInformationMessage(`当前模型已切换为 ${picked.label} / ${picked.description}`);
    });
    register("multiModelAi.clearChatHistory", async () => {
        await chatSession.clearChat();
    });
    register("multiModelAi.newChat", async () => {
        await chatSession.newChat();
        await revealChatPanel();
    });
    register("multiModelAi.testApiConnect", async () => {
        ensureActiveModelConfigured();
        const result = await modelManager.healthCheck();
        vscode.window.showInformationMessage(`连通性测试结果：${result}`);
    });
    register("multiModelAi.generateCode", async () => {
        ensureActiveModelConfigured();
        const input = await vscode.window.showInputBox({
            title: "生成代码",
            prompt: "描述你希望生成的代码"
        });
        if (!input) {
            return;
        }
        const editor = vscode.window.activeTextEditor;
        const language = editor?.document.languageId;
        const response = await (0, code_generate_1.generateCode)(modelManager, input, language, await buildInvocationContext());
        await chatSession.appendExchange(input, response);
        const generatedCode = (0, response_utils_1.parseResponseContent)(response).primaryCode ?? response;
        if (vscode.window.activeTextEditor) {
            await (0, editor_utils_1.replaceSelection)(generatedCode);
            return;
        }
        await revealChatPanel();
        vscode.window.showInformationMessage("代码已生成并发送到聊天面板。当前没有活动编辑器，未自动插入文件。");
    });
    register("multiModelAi.explainCode", async () => {
        ensureActiveModelConfigured();
        const invocationContext = await buildInvocationContext();
        const result = await withSelectedCode((payload) => (0, code_explain_1.explainCode)(modelManager, payload, invocationContext));
        await chatSession.appendExchange(result.prompt, result.response);
    });
    register("multiModelAi.refactorCode", async () => {
        ensureActiveModelConfigured();
        const invocationContext = await buildInvocationContext();
        const result = await withSelectedCode((payload) => (0, code_refactor_1.refactorCode)(modelManager, payload, invocationContext));
        await chatSession.appendExchange(result.prompt, result.response);
        await showFeatureResult("代码重构", result, revealChatPanel);
    });
    register("multiModelAi.generateComments", async () => {
        ensureActiveModelConfigured();
        const invocationContext = await buildInvocationContext();
        const result = await withSelectedCode((payload) => (0, comment_gen_1.generateComments)(modelManager, payload, invocationContext));
        await chatSession.appendExchange(result.prompt, result.response);
        await showFeatureResult("注释生成", result, revealChatPanel);
    });
    register("multiModelAi.generateUnitTests", async () => {
        ensureActiveModelConfigured();
        const invocationContext = await buildInvocationContext();
        const result = await withSelectedCode((payload) => (0, test_gen_1.generateUnitTests)(modelManager, payload, invocationContext));
        await chatSession.appendExchange(result.prompt, result.response);
        await showFeatureResult("单测生成", result, revealChatPanel);
    });
    register("multiModelAi.fixCode", async () => {
        ensureActiveModelConfigured();
        const invocationContext = await buildInvocationContext();
        const result = await withSelectedCode((payload) => (0, code_fix_1.fixCode)(modelManager, payload, invocationContext));
        await chatSession.appendExchange(result.prompt, result.response);
        await showFeatureResult("代码修复", result, revealChatPanel);
    });
    register("multiModelAi.addSelectionToChat", async () => {
        const selected = (0, editor_utils_1.getSelectedCode)((0, editor_utils_1.getActiveEditorOrThrow)());
        if (!selected.code.trim()) {
            throw new Error("请先选中代码。");
        }
        await chatSession.addThreadContext({
            type: "selection",
            title: selected.filePath
                ? `选中代码 · ${vscode.workspace.asRelativePath(selected.filePath)}`
                : "选中代码",
            description: `${selected.language || "plaintext"} 代码片段`,
            content: (0, prompt_builder_1.buildSelectionContextMessage)(selected)
        });
        await revealChatPanel();
    });
    register("multiModelAi.addFileToChat", async () => {
        const fileContext = (0, editor_utils_1.getActiveFileContext)();
        const relativePath = fileContext.filePath
            ? vscode.workspace.asRelativePath(fileContext.filePath)
            : "当前文件";
        await chatSession.addThreadContext({
            type: "file",
            title: `当前文件 · ${relativePath}`,
            description: fileContext.truncated ? "文件内容已截断" : "完整文件内容",
            content: (0, prompt_builder_1.buildFileContextMessage)(fileContext)
        });
        await revealChatPanel();
    });
    register("multiModelAi.addWorkspaceSummaryToChat", async () => {
        const autoContext = workspaceContextManager.getAutoContext();
        await chatSession.addThreadContext({
            type: "workspace-summary",
            title: "项目摘要",
            description: autoContext.activeFile
                ? `当前文件：${autoContext.activeFile}`
                : "工作区概览",
            content: (0, prompt_builder_1.buildWorkspaceSummaryMessage)(autoContext)
        });
        await revealChatPanel();
    });
    register("multiModelAi.readProjectFile", async (resource) => {
        let targetPath;
        if (resource?.scheme === "file") {
            targetPath = vscode.workspace.asRelativePath(resource, false);
        }
        else {
            const fileOptions = await workspaceContextManager.listProjectFiles();
            if (!fileOptions.length) {
                throw new Error("当前工作区没有可读取的项目文件。");
            }
            const picked = await vscode.window.showQuickPick(fileOptions, {
                title: "选择要读取并添加到对话的项目文件"
            });
            if (!picked) {
                return;
            }
            targetPath = picked;
        }
        const file = await workspaceContextManager.readWorkspaceFile(targetPath);
        await chatSession.addThreadContext({
            type: "workspace-file",
            title: file.relativePath,
            description: file.truncated ? "项目文件内容已截断" : "项目文件内容",
            content: (0, prompt_builder_1.buildWorkspaceFileMessage)(file)
        });
        await revealChatPanel();
    });
    register("multiModelAi.openProjectRules", async () => {
        const uri = await workspaceRulesManager.ensureRulesFile();
        const doc = await vscode.workspace.openTextDocument(uri);
        await vscode.window.showTextDocument(doc);
        return;
    });
    register("multiModelAi.addProjectRulesToChat", async () => {
        const rules = await workspaceRulesManager.readRules();
        if (!rules) {
            throw new Error("当前项目规则文件为空或不存在，请先创建并填写规则。");
        }
        await chatSession.addThreadContext({
            type: "project-rules",
            title: workspaceRulesManager.getConfiguredRelativePath(),
            description: "项目规则与代码约束",
            content: (0, prompt_builder_1.buildProjectRulesContextMessage)(rules)
        });
        await revealChatPanel();
    });
    register("multiModelAi.createProject", async () => {
        const name = await vscode.window.showInputBox({
            title: "创建项目",
            prompt: "输入项目名称"
        });
        if (!name) {
            return;
        }
        const description = await vscode.window.showInputBox({
            title: "创建项目",
            prompt: "输入项目用途或功能描述"
        });
        if (!description) {
            return;
        }
        const template = await vscode.window.showQuickPick([
            { label: "React + Vite + TypeScript", value: "react-vite-ts" },
            { label: "Node API + TypeScript", value: "node-api-ts" },
            { label: "Python Service", value: "python-service" },
            { label: "TypeScript Library", value: "ts-library" },
            { label: "Custom", value: "custom" }
        ], {
            title: "选择项目模板"
        });
        if (!template) {
            return;
        }
        const constraints = await vscode.window.showInputBox({
            title: "项目规则",
            prompt: "输入项目约束、代码规范或架构要求，可留空"
        });
        const result = await (0, project_scaffold_1.createProjectScaffold)({
            name,
            description,
            template: template.value,
            constraints: constraints || undefined
        }, workspaceRulesManager);
        await chatSession.appendLocalMessage("assistant", [
            `项目脚手架已创建。`,
            result.entryFile ? `入口文件：${result.entryFile}` : "",
            result.rulesFile ? `规则文件：${result.rulesFile}` : "",
            result.createdFiles.length
                ? `新建文件：\n${result.createdFiles.map((file) => `- ${file}`).join("\n")}`
                : "",
            result.skippedFiles.length
                ? `已存在未覆盖：\n${result.skippedFiles.map((file) => `- ${file}`).join("\n")}`
                : ""
        ]
            .filter(Boolean)
            .join("\n"));
        await revealChatPanel();
        vscode.window.showInformationMessage("项目骨架和规则文件已创建。");
    });
    register("multiModelAi.planProject", async () => {
        ensureActiveModelConfigured();
        const goal = await vscode.window.showInputBox({
            title: "项目规划",
            prompt: "描述你希望 AI 为当前项目规划什么，例如新增模块、重构、架构设计、实施路径"
        });
        if (!goal) {
            return;
        }
        const files = await workspaceContextManager.listProjectFiles(300);
        const response = await (0, project_plan_1.generateProjectPlan)(modelManager, {
            goal,
            workspaceSummary: chatSession.getWorkspaceSummaryPrompt() ?? "当前无工作区摘要",
            projectFiles: files,
            projectRules: await workspaceRulesManager.readRules(),
            threadContext: chatSession.getThreadContextPrompt()
        });
        await chatSession.appendExchange(`项目规划需求：${goal}`, response);
        await revealChatPanel();
    });
    register("multiModelAi.rebuildProjectIndex", async () => {
        await chatSession.rebuildProjectIndex();
        vscode.window.showInformationMessage("项目索引已重建。");
        await revealChatPanel();
    });
    register("multiModelAi.searchProjectContext", async () => {
        const query = await vscode.window.showInputBox({
            title: "搜索项目上下文",
            prompt: "输入要检索的模块名、函数名、业务关键词或技术术语"
        });
        if (!query) {
            return;
        }
        const results = chatSession.searchProjectIndex(query);
        if (!results.length) {
            vscode.window.showWarningMessage("当前索引未命中结果，请先重建索引或更换关键词。");
            return;
        }
        const picked = await vscode.window.showQuickPick(results.map((item) => ({
            label: item.path,
            description: `匹配分数 ${item.score}`,
            detail: item.excerpt
        })), {
            title: "选择要加入线程上下文的项目搜索结果"
        });
        if (!picked) {
            return;
        }
        const file = await workspaceContextManager.readWorkspaceFile(picked.label);
        await chatSession.addThreadContext({
            type: "workspace-file",
            title: file.relativePath,
            description: "来自项目搜索结果",
            content: (0, prompt_builder_1.buildWorkspaceFileMessage)(file)
        });
        await revealChatPanel();
    });
    register("multiModelAi.focusRightSidebar", async () => {
        await (0, chat_open_1.openPreferredChatView)();
    });
    register("multiModelAi.reviewCode", async () => {
        ensureActiveModelConfigured();
        const invocationContext = await buildInvocationContext();
        const result = await withSelectionOrActiveFile((payload) => (0, code_review_1.reviewCode)(modelManager, payload, invocationContext));
        await chatSession.appendExchange(result.prompt, result.response);
        await revealChatPanel();
    });
    register("multiModelAi.generateApiDocs", async () => {
        ensureActiveModelConfigured();
        const invocationContext = await buildInvocationContext();
        const result = await withSelectionOrActiveFile((payload) => (0, api_doc_gen_1.generateApiDocs)(modelManager, payload, invocationContext));
        await chatSession.appendExchange(result.prompt, result.response);
        await showFeatureResult("API 文档生成", result, revealChatPanel);
    });
    register("multiModelAi.analyzePerformance", async () => {
        ensureActiveModelConfigured();
        const invocationContext = await buildInvocationContext();
        const result = await withSelectionOrActiveFile((payload) => (0, perf_analysis_1.analyzePerformance)(modelManager, payload, invocationContext));
        await chatSession.appendExchange(result.prompt, result.response);
        await revealChatPanel();
    });
    register("multiModelAi.optimizeCode", async () => {
        await vscode.commands.executeCommand("multiModelAi.analyzePerformance");
    });
    register("multiModelAi.auditSecurity", async () => {
        ensureActiveModelConfigured();
        const invocationContext = await buildInvocationContext();
        const result = await withSelectionOrActiveFile((payload) => (0, security_audit_1.auditSecurity)(modelManager, payload, invocationContext));
        await chatSession.appendExchange(result.prompt, result.response);
        await revealChatPanel();
    });
    register("multiModelAi.batchRefactor", async () => {
        ensureActiveModelConfigured();
        const instruction = await vscode.window.showInputBox({
            title: "批量重构",
            prompt: "输入重构指令，例如：将所有 var 改为 const，或者添加错误处理"
        });
        if (!instruction) {
            return;
        }
        const patterns = await vscode.window.showInputBox({
            title: "文件模式",
            prompt: "输入文件匹配模式（正则表达式），例如：\\.ts$ 或 src/.*\\.js$",
            value: "\\.ts$"
        });
        if (!patterns) {
            return;
        }
        const invocationContext = await buildInvocationContext();
        const summary = await (0, batch_operations_1.batchRefactor)(modelManager, workspaceContextManager, instruction, [patterns], invocationContext);
        const message = [
            `批量重构完成：`,
            `总计：${summary.total} 个文件`,
            `成功：${summary.success} 个`,
            `失败：${summary.failed} 个`,
            summary.results
                .filter(r => r.success)
                .map(r => `✓ ${r.file}`)
                .join("\n"),
            summary.results
                .filter(r => !r.success)
                .map(r => `✗ ${r.file}: ${r.error}`)
                .join("\n")
        ].filter(Boolean).join("\n");
        await chatSession.appendLocalMessage("assistant", message);
        await revealChatPanel();
    });
    register("multiModelAi.batchAddComments", async () => {
        ensureActiveModelConfigured();
        const patterns = await vscode.window.showInputBox({
            title: "批量添加注释",
            prompt: "输入文件匹配模式（正则表达式）",
            value: "\\.ts$"
        });
        if (!patterns) {
            return;
        }
        const invocationContext = await buildInvocationContext();
        const summary = await (0, batch_operations_1.batchAddComments)(modelManager, workspaceContextManager, [patterns], invocationContext);
        const message = [
            `批量添加注释完成：`,
            `总计：${summary.total} 个文件`,
            `成功：${summary.success} 个`,
            `失败：${summary.failed} 个`
        ].join("\n");
        await chatSession.appendLocalMessage("assistant", message);
        await revealChatPanel();
    });
    register("multiModelAi.batchFixCode", async () => {
        ensureActiveModelConfigured();
        const patterns = await vscode.window.showInputBox({
            title: "批量修复代码",
            prompt: "输入文件匹配模式（正则表达式）",
            value: "\\.ts$"
        });
        if (!patterns) {
            return;
        }
        const invocationContext = await buildInvocationContext();
        const summary = await (0, batch_operations_1.batchFixCode)(modelManager, workspaceContextManager, [patterns], invocationContext);
        const message = [
            `批量修复代码完成：`,
            `总计：${summary.total} 个文件`,
            `成功：${summary.success} 个`,
            `失败：${summary.failed} 个`
        ].join("\n");
        await chatSession.appendLocalMessage("assistant", message);
        await revealChatPanel();
    });
    register("multiModelAi.batchGenerateTests", async () => {
        ensureActiveModelConfigured();
        const patterns = await vscode.window.showInputBox({
            title: "批量生成测试",
            prompt: "输入文件匹配模式（正则表达式）",
            value: "\\.ts$"
        });
        if (!patterns) {
            return;
        }
        const invocationContext = await buildInvocationContext();
        const summary = await (0, batch_operations_1.batchGenerateTests)(modelManager, workspaceContextManager, [patterns], invocationContext);
        const message = [
            `批量生成测试完成：`,
            `总计：${summary.total} 个文件`,
            `成功：${summary.success} 个`,
            `失败：${summary.failed} 个`
        ].join("\n");
        await chatSession.appendLocalMessage("assistant", message);
        await revealChatPanel();
    });
    register("multiModelAi.batchGenerateDocs", async () => {
        ensureActiveModelConfigured();
        const patterns = await vscode.window.showInputBox({
            title: "批量生成文档",
            prompt: "输入文件匹配模式（正则表达式）",
            value: "\\.ts$"
        });
        if (!patterns) {
            return;
        }
        const invocationContext = await buildInvocationContext();
        const summary = await (0, batch_operations_1.batchGenerateDocs)(modelManager, workspaceContextManager, [patterns], invocationContext);
        const message = [
            `批量生成文档完成：`,
            `总计：${summary.total} 个文件`,
            `成功：${summary.success} 个`,
            `失败：${summary.failed} 个`
        ].join("\n");
        await chatSession.appendLocalMessage("assistant", message);
        await revealChatPanel();
    });
    register("multiModelAi.generateCommitMessage", async () => {
        ensureActiveModelConfigured();
        try {
            const commitMessage = await (0, git_integration_1.generateCommitMessage)(modelManager);
            await vscode.env.clipboard.writeText(commitMessage);
            vscode.window.showInformationMessage(`提交消息已生成并复制到剪贴板：\n${commitMessage}`);
            await chatSession.appendLocalMessage("assistant", `生成的提交消息：\n${commitMessage}`);
            await revealChatPanel();
        }
        catch (error) {
            vscode.window.showErrorMessage(`生成提交消息失败：${error instanceof Error ? error.message : String(error)}`);
        }
    });
    register("multiModelAi.reviewPullRequest", async () => {
        ensureActiveModelConfigured();
        try {
            const invocationContext = await buildInvocationContext();
            const result = await (0, git_integration_1.reviewPullRequest)(modelManager, workspaceContextManager, invocationContext);
            await chatSession.appendExchange(result.prompt, result.response);
            await revealChatPanel();
        }
        catch (error) {
            vscode.window.showErrorMessage(`PR 审查失败：${error instanceof Error ? error.message : String(error)}`);
        }
    });
    register("multiModelAi.generateReleaseNotes", async () => {
        ensureActiveModelConfigured();
        try {
            const releaseNotes = await (0, git_integration_1.generateReleaseNotes)(modelManager);
            await chatSession.appendLocalMessage("assistant", `生成的发布说明：\n${releaseNotes}`);
            await revealChatPanel();
        }
        catch (error) {
            vscode.window.showErrorMessage(`生成发布说明失败：${error instanceof Error ? error.message : String(error)}`);
        }
    });
}
//# sourceMappingURL=register-commands.js.map