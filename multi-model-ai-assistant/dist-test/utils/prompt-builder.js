"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.buildChatPrompt = buildChatPrompt;
exports.buildWorkspaceRulesSystemPrompt = buildWorkspaceRulesSystemPrompt;
exports.buildFeaturePrompt = buildFeaturePrompt;
exports.buildCodeGenerationPrompt = buildCodeGenerationPrompt;
exports.buildSelectionContextMessage = buildSelectionContextMessage;
exports.buildFileContextMessage = buildFileContextMessage;
exports.buildWorkspaceSummaryMessage = buildWorkspaceSummaryMessage;
exports.buildWorkspaceFileMessage = buildWorkspaceFileMessage;
exports.buildProjectRulesContextMessage = buildProjectRulesContextMessage;
exports.buildThreadContextSystemPrompt = buildThreadContextSystemPrompt;
exports.buildProjectSearchContextMessage = buildProjectSearchContextMessage;
exports.buildInvocationContextBlock = buildInvocationContextBlock;
exports.buildEngineeringTaskBriefMessage = buildEngineeringTaskBriefMessage;
function buildChatPrompt(message, language) {
    return [
        language ? `优先使用以下语言回复：${language}` : "",
        message
    ]
        .filter(Boolean)
        .join("\n");
}
function buildWorkspaceRulesSystemPrompt(projectRules) {
    return [
        "以下是当前工作区的项目规则和代码约束，回答、生成、重构和补全时必须遵守：",
        "```rules",
        projectRules,
        "```"
    ].join("\n");
}
function buildFeaturePrompt(request, projectRules) {
    return [
        request.instruction,
        projectRules ? buildWorkspaceRulesSystemPrompt(projectRules) : "",
        `代码语言：${request.language || "plaintext"}`,
        request.filePath ? `文件路径：${request.filePath}` : "",
        "代码如下：",
        "```",
        request.code,
        "```"
    ]
        .filter(Boolean)
        .join("\n");
}
function buildCodeGenerationPrompt(userInput, languageHint, projectRules) {
    return [
        "请根据以下需求生成可直接使用的生产级代码。",
        projectRules ? buildWorkspaceRulesSystemPrompt(projectRules) : "",
        languageHint ? `优先使用语言：${languageHint}` : "",
        "在合适时请使用代码块返回结果。",
        userInput
    ]
        .filter(Boolean)
        .join("\n");
}
function buildSelectionContextMessage(input) {
    return [
        "以下内容作为当前对话上下文，请在后续回答中一并考虑：",
        input.filePath ? `文件路径：${input.filePath}` : "",
        `语言：${input.language || "plaintext"}`,
        "```",
        input.code,
        "```"
    ]
        .filter(Boolean)
        .join("\n");
}
function buildFileContextMessage(input) {
    return [
        "以下文件已添加到当前对话上下文：",
        input.filePath ? `文件路径：${input.filePath}` : "",
        `语言：${input.language || "plaintext"}`,
        input.truncated ? "注意：文件内容过长，已按长度截断。" : "",
        "```",
        input.content,
        "```"
    ]
        .filter(Boolean)
        .join("\n");
}
function buildWorkspaceSummaryMessage(input) {
    return [
        "以下是当前工作区上下文，请在后续回答中结合考虑：",
        input.workspaceFolders.length
            ? `工作区：${input.workspaceFolders.join(", ")}`
            : "工作区：未打开",
        input.activeFile ? `当前活动文件：${input.activeFile}` : "",
        input.openFiles.length
            ? `当前已打开文件：\n${input.openFiles.map((file) => `- ${file}`).join("\n")}`
            : "",
        input.recentFiles?.length
            ? `最近访问文件：\n${input.recentFiles.map((file) => `- ${file}`).join("\n")}`
            : ""
    ]
        .filter(Boolean)
        .join("\n");
}
function buildWorkspaceFileMessage(input) {
    return [
        "以下是从当前项目读取的文件内容：",
        `文件路径：${input.relativePath}`,
        `语言：${input.language || "plaintext"}`,
        input.truncated ? "注意：文件内容过长，已按长度截断。" : "",
        "```",
        input.content,
        "```"
    ]
        .filter(Boolean)
        .join("\n");
}
function buildProjectRulesContextMessage(projectRules) {
    return [
        "以下是当前项目规则文件内容，请在后续回答中严格遵守：",
        "```rules",
        projectRules,
        "```"
    ].join("\n");
}
function buildThreadContextSystemPrompt(items) {
    if (!items.length) {
        return "";
    }
    return [
        "以下是用户显式添加到当前线程的上下文，请优先结合这些内容回答：",
        ...items.map((item, index) => [
            `## 上下文 ${index + 1}`,
            `类型：${item.type}`,
            `标题：${item.title}`,
            item.description ? `说明：${item.description}` : "",
            item.content
        ].filter(Boolean).join("\n"))
    ].join("\n\n");
}
function buildProjectSearchContextMessage(items) {
    if (!items.length) {
        return "";
    }
    return [
        "以下内容由扩展根据当前问题自动从工作区整理得到，请优先结合这些项目文件片段回答：",
        ...items.map((item, index) => [
            `## 自动上下文 ${index + 1}`,
            `文件路径：${item.path}`,
            item.source ? `来源：${item.source}` : "",
            item.reason ? `关联理由：${item.reason}` : "",
            item.language ? `语言：${item.language}` : "",
            item.startLine && item.endLine
                ? `行号：${item.startLine}-${item.endLine}`
                : "",
            "内容：",
            "```",
            item.content || item.excerpt,
            "```"
        ].filter(Boolean).join("\n"))
    ].join("\n\n");
}
function buildInvocationContextBlock(context) {
    if (!context) {
        return "";
    }
    return [
        context.projectRules
            ? buildWorkspaceRulesSystemPrompt(context.projectRules)
            : "",
        context.workspaceSummary
            ? [
                "以下是当前工作区摘要，请在回答中结合考虑：",
                context.workspaceSummary
            ].join("\n")
            : "",
        context.threadContext
            ? [
                "以下是当前线程显式上下文，请优先结合考虑：",
                context.threadContext
            ].join("\n")
            : ""
    ]
        .filter(Boolean)
        .join("\n\n");
}
function buildEngineeringTaskBriefMessage(task) {
    return [
        "以下是本轮工程对话任务简报，请据此决定分析深度、代码输出和验证方式：",
        `任务类型：${task.intent}`,
        `响应方式：${task.responseStyle}`,
        `任务摘要：${task.summary}`,
        `目标：${task.goal}`,
        task.constraints.length
            ? `约束：\n${task.constraints.map((item) => `- ${item}`).join("\n")}`
            : "",
        task.requestedOutput.length
            ? `期望输出：\n${task.requestedOutput.map((item) => `- ${item}`).join("\n")}`
            : "",
        task.validationFocus.length
            ? `验证重点：\n${task.validationFocus.map((item) => `- ${item}`).join("\n")}`
            : "",
        `是否应生成代码：${task.shouldGenerateCode ? "是" : "否"}`,
        `是否应先规划：${task.shouldPlan ? "是" : "否"}`,
        `是否应验证：${task.shouldVerify ? "是" : "否"}`,
        `建议关注文件数量：${task.preferredFileCount}`,
        task.relatedPaths.length
            ? `用户显式提到的路径：\n${task.relatedPaths.map((item) => `- ${item}`).join("\n")}`
            : ""
    ]
        .filter(Boolean)
        .join("\n");
}
//# sourceMappingURL=prompt-builder.js.map