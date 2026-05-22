import { FEATURE_SYSTEM_PROMPT } from "../constant/model";
import {
  AgentExecutionState,
  AgentFileChange,
  AgentFileChangePlan,
  AgentMode,
  AgentTaskPlan,
  ChatMessage,
  EngineeringTaskBrief,
  ProjectSearchResult,
  VerificationReport,
  WorkspaceContextFile
} from "../types";
import {
  buildEngineeringTaskBriefMessage,
  buildInvocationContextBlock
} from "../utils/prompt-builder";
import { parseJsonResponse } from "../utils/response-utils";
import { AgentExecutionManager } from "./agent-execution-manager";
import { ModelManager } from "./model-manager";
import { applyReplacePatch } from "./text-patch";
import { WorkspaceContextManager } from "./workspace-context-manager";
import { WorkspaceVerificationRunner } from "./workspace-verification-runner";

export interface AgentTaskRunInput {
  prompt: string;
  agentMode: AgentMode;
  conversationHistory: ChatMessage[];
  projectRules?: string;
  workspaceSummary?: string;
  threadContext?: string;
  relatedFiles: ProjectSearchResult[];
  taskBrief: EngineeringTaskBrief;
  initialState: AgentExecutionState;
}

export interface AgentTaskRunResult {
  assistantMessage: string;
  executionState: AgentExecutionState;
  appliedChanges: AgentFileChange[];
}

interface AgentTaskRunHooks {
  onStateChange: (state: AgentExecutionState) => Promise<void>;
}

interface GeneratedFileBundle {
  summary?: string;
  files: Array<{
    path: string;
    action?: string;
    summary?: string;
    mode?: "full" | "patch";
    patch?: string;
    content?: string;
  }>;
}

interface GeneratedFileRecord {
  path: string;
  action: "create" | "update" | "delete";
  summary?: string;
  mode: "full" | "patch";
  patch?: string;
  content?: string;
}

interface PreviewSession {
  prompt: string;
  plan: AgentTaskPlan;
  relatedFiles: ProjectSearchResult[];
  fileChanges: AgentFileChange[];
  taskBrief: EngineeringTaskBrief;
}

interface VerificationRunnerLike {
  run(taskBrief: EngineeringTaskBrief): Promise<VerificationReport>;
}

export class AgentTaskRunner {
  private previewSessions = new Map<string, PreviewSession>();

  public constructor(
    private readonly modelManager: ModelManager,
    private readonly workspaceContextManager: WorkspaceContextManager,
    private readonly agentExecutionManager: AgentExecutionManager,
    private readonly verificationRunner?: VerificationRunnerLike
  ) {}

  public async run(
    input: AgentTaskRunInput,
    hooks: AgentTaskRunHooks
  ): Promise<AgentTaskRunResult> {
    let state = this.agentExecutionManager.updatePhase(
      input.initialState,
      "planning",
      "正在生成任务计划",
      {
        relatedFiles: input.relatedFiles
      }
    );
    await hooks.onStateChange(state);

    const plan = await this.generateTaskPlan(input);
    state = this.agentExecutionManager.applyPlan(state, plan, input.relatedFiles);
    await hooks.onStateChange(state);

    if (!plan.requiresChanges || !plan.fileChanges.length) {
      const assistantMessage = this.composePlanOnlySummary(plan);
      state = this.agentExecutionManager.markCompleted(
        state,
        input.relatedFiles,
        state.planText,
        {
          finalReport: assistantMessage
        }
      );
      this.previewSessions.delete(state.runId);
      await hooks.onStateChange(state);
      return {
        assistantMessage,
        executionState: state,
        appliedChanges: []
      };
    }

    const previewChanges = await this.generatePreviewChanges(input, plan);
    state = this.agentExecutionManager.markAwaitingApproval(
      state,
      "已生成改动预览，等待确认写入",
      previewChanges
    );
    this.previewSessions.set(state.runId, {
      prompt: input.prompt,
      plan,
      relatedFiles: input.relatedFiles,
      fileChanges: previewChanges,
      taskBrief: input.taskBrief
    });
    await hooks.onStateChange(state);

    const assistantMessage = this.composePreviewSummary(plan, previewChanges);
    return {
      assistantMessage,
      executionState: state,
      appliedChanges: []
    };
  }

  public async applyPendingRun(
    state: AgentExecutionState,
    hooks: AgentTaskRunHooks
  ): Promise<AgentTaskRunResult> {
    const session = this.previewSessions.get(state.runId);
    if (!session) {
      throw new Error("未找到待确认的 Agent 改动预览。请重新执行一次任务。");
    }

    let nextState = this.agentExecutionManager.updatePhase(
      state,
      "executing",
      "正在应用确认后的文件改动",
      {
        pendingApproval: false
      }
    );
    await hooks.onStateChange(nextState);

    const appliedChanges: AgentFileChange[] = [];

    for (const [index, change] of session.fileChanges.entries()) {
      nextState = this.agentExecutionManager.markStepProgress(
        nextState,
        Math.min(index, Math.max(nextState.planSteps.length - 1, 0)),
        `正在写入 ${change.path}`
      );
      nextState = this.agentExecutionManager.updateFileChangeStatus(
        nextState,
        change.path,
        "in_progress"
      );
      await hooks.onStateChange(nextState);

      try {
        await this.applySingleChange(change);
        nextState = this.agentExecutionManager.updateFileChangeStatus(
          nextState,
          change.path,
          "completed"
        );
        appliedChanges.push({
          ...change,
          status: "completed"
        });
      } catch (error) {
        nextState = this.agentExecutionManager.updateFileChangeStatus(
          nextState,
          change.path,
          "failed",
          error instanceof Error ? error.message : String(error)
        );
      }

      await hooks.onStateChange(nextState);
    }

    const failedChanges = nextState.fileChanges.filter((item) => item.status === "failed");
    let verificationReport: VerificationReport | undefined;

    if (!failedChanges.length && appliedChanges.length && session.taskBrief.shouldVerify && this.verificationRunner) {
      nextState = this.agentExecutionManager.updatePhase(
        nextState,
        "executing",
        "正在执行变更后的自动验证"
      );
      await hooks.onStateChange(nextState);
      verificationReport = await this.verificationRunner.run(session.taskBrief);
    }

    const assistantMessage = this.composeExecutionSummary(
      session.plan,
      appliedChanges,
      failedChanges,
      verificationReport
    );

    nextState = failedChanges.length && !appliedChanges.length
      ? this.agentExecutionManager.markError(
          nextState,
          "Agent 执行失败",
          failedChanges.map((item) => `${item.path}：${item.error || "写入失败"}`).join("\n"),
          {
            finalReport: assistantMessage
          }
        )
      : this.agentExecutionManager.markCompleted(
          nextState,
          session.relatedFiles,
          nextState.planText,
          {
            verificationReport,
            taskBrief: session.taskBrief,
            finalReport: assistantMessage
          }
        );

    this.previewSessions.delete(state.runId);
    await hooks.onStateChange(nextState);

    return {
      assistantMessage,
      executionState: nextState,
      appliedChanges
    };
  }

  public discardPendingRun(runId: string): void {
    this.previewSessions.delete(runId);
  }

  private async generatePreviewChanges(
    input: AgentTaskRunInput,
    plan: AgentTaskPlan
  ): Promise<AgentFileChange[]> {
    const generatedFiles = await this.generateFileBundle(input, plan);
    const targetFiles = await this.readTargetFiles(plan.fileChanges);
    const targetMap = new Map(targetFiles.map((item) => [item.relativePath, item]));
    const generatedMap = new Map<string, GeneratedFileRecord>();

    for (const item of generatedFiles.files) {
      const normalizedPath = this.normalizeWorkspacePath(item.path);
      if (!normalizedPath) {
        continue;
      }

      const sourcePlan = plan.fileChanges.find((planItem) => planItem.path === normalizedPath);
      const mode = item.mode === "patch" ? "patch" : "full";
      generatedMap.set(normalizedPath, {
        path: normalizedPath,
        action: this.normalizeAction(item.action || sourcePlan?.action || "update"),
        summary: item.summary,
        mode,
        patch: typeof item.patch === "string" ? item.patch : undefined,
        content: typeof item.content === "string" ? item.content : undefined
      });
    }

    const previewChanges: AgentFileChange[] = [];

    for (const planItem of plan.fileChanges) {
      const targetFile = targetMap.get(planItem.path);
      const generated = generatedMap.get(planItem.path)
        ?? await this.generateSingleFile(input, plan, planItem, targetFile);
      const originalContent = targetFile?.content ?? "";

      if (planItem.action === "delete") {
        previewChanges.push({
          ...planItem,
          status: "pending",
          mode: "full",
          originalContent,
          proposedContent: "",
          patch: undefined,
          error: "删除文件需要用户手动确认"
        });
        continue;
      }

      if (!generated) {
        previewChanges.push({
          ...planItem,
          status: "failed",
          mode: "full",
          originalContent,
          error: "模型未返回任何改动内容。"
        });
        continue;
      }

      const normalized = this.resolveGeneratedContent(planItem, generated, originalContent);
      previewChanges.push({
        ...planItem,
        summary: generated.summary?.trim() || planItem.summary,
        status: normalized.error ? "failed" : "pending",
        mode: normalized.mode,
        originalContent,
        proposedContent: normalized.proposedContent,
        patch: normalized.patch,
        error: normalized.error
      });
    }

    return previewChanges;
  }

  private async generateTaskPlan(input: AgentTaskRunInput): Promise<AgentTaskPlan> {
    const prompt = [
      buildInvocationContextBlock({
        projectRules: input.projectRules,
        workspaceSummary: input.workspaceSummary,
        threadContext: input.threadContext
      }),
      buildEngineeringTaskBriefMessage(input.taskBrief),
      this.buildConversationBlock(input.conversationHistory),
      this.buildRetrievedFilesBlock(input.relatedFiles),
      "你现在处于 VSCode 的 Agent 自动执行模式，需要先输出一个可执行计划。",
      "你必须只返回一个 JSON 对象，不要使用 Markdown 代码块，不要添加任何解释。",
      "JSON 结构：",
      JSON.stringify({
        summary: "一句话概括本次任务",
        requiresChanges: true,
        steps: ["步骤 1", "步骤 2"],
        assumptions: ["关键假设 1"],
        risks: ["关键风险 1"],
        fileChanges: [
          {
            path: "src/example.ts",
            action: "update",
            summary: "该文件的改动目标",
            language: "typescript"
          }
        ],
        verification: ["建议执行的验证步骤"],
        response: "如果不需要改文件，给用户的直接回复"
      }, null, 2),
      "约束：",
      "- 只允许使用相对于当前工作区的文件路径。",
      "- 最多规划 5 个目标文件，优先最关键的文件。",
      "- 除非用户明确要求，否则不要删除文件；优先 update/create。",
      "- 如果任务只是解释、分析或答疑，requiresChanges 必须为 false。",
      `当前模式：${input.agentMode}`,
      `用户需求：${input.prompt}`
    ]
      .filter(Boolean)
      .join("\n\n");

    const response = await this.modelManager.chat([
      { role: "system", content: FEATURE_SYSTEM_PROMPT },
      { role: "user", content: prompt }
    ]);

    const parsed = parseJsonResponse<any>(response);
    if (!parsed || typeof parsed !== "object") {
      throw new Error("Agent 任务计划解析失败，模型没有返回可识别的 JSON。");
    }

    const fileChanges = Array.isArray(parsed.fileChanges)
      ? parsed.fileChanges
          .map((item: unknown) => this.normalizeFileChange(item))
          .filter((item: AgentFileChangePlan | undefined): item is AgentFileChangePlan => Boolean(item))
          .slice(0, 5)
      : [];

    const steps = Array.isArray(parsed.steps)
      ? parsed.steps.map((item: unknown) => String(item).trim()).filter(Boolean).slice(0, 8)
      : [];

    const verification = Array.isArray(parsed.verification)
      ? parsed.verification.map((item: unknown) => String(item).trim()).filter(Boolean).slice(0, 6)
      : [];
    const assumptions = Array.isArray(parsed.assumptions)
      ? parsed.assumptions.map((item: unknown) => String(item).trim()).filter(Boolean).slice(0, 5)
      : [];
    const risks = Array.isArray(parsed.risks)
      ? parsed.risks.map((item: unknown) => String(item).trim()).filter(Boolean).slice(0, 5)
      : [];

    const summary = String(parsed.summary || "").trim()
      || "已生成任务计划";

    return {
      summary,
      requiresChanges: Boolean(parsed.requiresChanges ?? fileChanges.length > 0),
      steps: steps.length
        ? steps
        : fileChanges.map((item: AgentFileChangePlan, index: number) => `处理文件 ${index + 1}：${item.path}`),
      fileChanges,
      verification,
      assumptions,
      risks,
      response: typeof parsed.response === "string" ? parsed.response.trim() : undefined
    };
  }

  private async generateFileBundle(
    input: AgentTaskRunInput,
    plan: AgentTaskPlan
  ): Promise<GeneratedFileBundle> {
    const targetFiles = await this.readTargetFiles(plan.fileChanges);
    const prompt = [
      buildInvocationContextBlock({
        projectRules: input.projectRules,
        workspaceSummary: input.workspaceSummary,
        threadContext: input.threadContext
      }),
      buildEngineeringTaskBriefMessage(input.taskBrief),
      this.buildConversationBlock(input.conversationHistory),
      this.buildRetrievedFilesBlock(input.relatedFiles),
      "下面是本次任务的执行计划，请基于它生成文件改动预览。",
      `计划摘要：${plan.summary}`,
      `计划步骤：\n${plan.steps.map((step, index) => `${index + 1}. ${step}`).join("\n")}`,
      `目标文件：\n${plan.fileChanges.map((item) => `- [${item.action}] ${item.path}：${item.summary}`).join("\n")}`,
      this.buildTargetFilesBlock(targetFiles),
      "你必须只返回一个 JSON 对象，不要使用 Markdown，不要输出 diff 解释文本。",
      "更新已有文件时优先使用 patch 模式，只有在无法精确 patch 时才使用 full 模式。",
      "patch 语法必须为重复块：",
      "<<<<<< SEARCH",
      "原始片段",
      "======",
      "替换片段",
      ">>>>>> REPLACE",
      "JSON 结构：",
      JSON.stringify({
        summary: "本次预览的整体摘要",
        files: [
          {
            path: "src/example.ts",
            action: "update",
            summary: "该文件已完成的改动",
            mode: "patch",
            patch: "<<<<<< SEARCH\nold\n======\nnew\n>>>>>> REPLACE",
            content: "仅当 mode 为 full 时提供完整文件内容"
          }
        ]
      }, null, 2),
      "约束：",
      "- files 必须覆盖计划中的所有目标文件。",
      "- create 文件使用 full 模式，返回完整 content。",
      "- update 文件优先使用 patch；如果用 full，content 必须是完整文件。",
      "- 不要新增计划之外的文件。",
      `用户需求：${input.prompt}`
    ]
      .filter(Boolean)
      .join("\n\n");

    const response = await this.modelManager.chat([
      { role: "system", content: FEATURE_SYSTEM_PROMPT },
      { role: "user", content: prompt }
    ]);

    const parsed = parseJsonResponse<GeneratedFileBundle>(response);
    if (!parsed || !Array.isArray(parsed.files)) {
      throw new Error("Agent 文件预览解析失败，模型没有返回可识别的文件 JSON。");
    }

    return parsed;
  }

  private async generateSingleFile(
    input: AgentTaskRunInput,
    plan: AgentTaskPlan,
    change: AgentFileChangePlan,
    targetFile?: WorkspaceContextFile
  ): Promise<GeneratedFileRecord | undefined> {
    const prompt = [
      buildInvocationContextBlock({
        projectRules: input.projectRules,
        workspaceSummary: input.workspaceSummary,
        threadContext: input.threadContext
      }),
      buildEngineeringTaskBriefMessage(input.taskBrief),
      this.buildRetrievedFilesBlock(input.relatedFiles),
      `当前正在补生成单个目标文件：${change.path}`,
      `任务摘要：${plan.summary}`,
      `文件改动目标：${change.summary}`,
      this.buildTargetFilesBlock(targetFile ? [targetFile] : []),
      "你必须只返回一个 JSON 对象，不要使用 Markdown。",
      JSON.stringify({
        path: change.path,
        action: change.action,
        summary: change.summary,
        mode: change.action === "create" ? "full" : "patch",
        patch: "<<<<<< SEARCH\nold\n======\nnew\n>>>>>> REPLACE",
        content: "完整文件内容"
      }, null, 2),
      `用户需求：${input.prompt}`
    ]
      .filter(Boolean)
      .join("\n\n");

    const response = await this.modelManager.chat([
      { role: "system", content: FEATURE_SYSTEM_PROMPT },
      { role: "user", content: prompt }
    ]);

    const parsed = parseJsonResponse<GeneratedFileRecord>(response);
    if (!parsed) {
      return undefined;
    }

    const path = this.normalizeWorkspacePath(String(parsed.path || ""));
    if (!path) {
      return undefined;
    }

    return {
      path,
      action: this.normalizeAction(parsed.action || change.action),
      summary: typeof parsed.summary === "string" ? parsed.summary : undefined,
      mode: parsed.mode === "patch" ? "patch" : "full",
      patch: typeof parsed.patch === "string" ? parsed.patch : undefined,
      content: typeof parsed.content === "string" ? parsed.content : undefined
    };
  }

  private resolveGeneratedContent(
    planItem: AgentFileChangePlan,
    generated: GeneratedFileRecord,
    originalContent: string
  ): {
    mode: "full" | "patch";
    patch?: string;
    proposedContent?: string;
    error?: string;
  } {
    if (planItem.action === "create") {
      if (!generated.content?.trim()) {
        return {
          mode: "full",
          error: "create 文件缺少完整内容。"
        };
      }

      return {
        mode: "full",
        proposedContent: generated.content
      };
    }

    if (generated.mode === "patch" && generated.patch?.trim()) {
      try {
        const result = applyReplacePatch(originalContent, generated.patch);
        return {
          mode: "patch",
          patch: generated.patch,
          proposedContent: result.content
        };
      } catch (error) {
        if (generated.content?.trim()) {
          return {
            mode: "full",
            proposedContent: generated.content,
            error: `patch 预览失败，已回退为 full 内容：${error instanceof Error ? error.message : String(error)}`
          };
        }

        return {
          mode: "patch",
          patch: generated.patch,
          error: error instanceof Error ? error.message : String(error)
        };
      }
    }

    if (generated.content?.trim()) {
      return {
        mode: "full",
        proposedContent: generated.content
      };
    }

    return {
      mode: generated.mode,
      patch: generated.patch,
      error: "模型未返回可用的 patch 或完整内容。"
    };
  }

  private async applySingleChange(change: AgentFileChange): Promise<void> {
    if (change.action === "delete") {
      await this.workspaceContextManager.deleteWorkspaceFile(change.path);
      return;
    }

    if (!change.proposedContent?.trim()) {
      throw new Error("没有可写入的目标内容。");
    }

    await this.workspaceContextManager.writeWorkspaceFile(change.path, change.proposedContent);
  }

  private composePlanOnlySummary(plan: AgentTaskPlan): string {
    return [
      plan.response?.trim() || "已完成任务分析，但当前需求不需要自动改文件。",
      "",
      `计划摘要：${plan.summary}`,
      plan.assumptions?.length
        ? `关键假设：\n${plan.assumptions.map((item) => `- ${item}`).join("\n")}`
        : "",
      plan.risks?.length
        ? `风险提示：\n${plan.risks.map((item) => `- ${item}`).join("\n")}`
        : "",
      plan.steps.length
        ? `建议步骤：\n${plan.steps.map((step, index) => `${index + 1}. ${step}`).join("\n")}`
        : "",
      plan.verification.length
        ? `验证建议：\n${plan.verification.map((item) => `- ${item}`).join("\n")}`
        : ""
    ]
      .filter(Boolean)
      .join("\n");
  }

  private composePreviewSummary(
    plan: AgentTaskPlan,
    fileChanges: AgentFileChange[]
  ): string {
    return [
      "已生成 Agent 改动预览，尚未写入文件。",
      "",
      `计划摘要：${plan.summary}`,
      plan.assumptions?.length
        ? `关键假设：\n${plan.assumptions.map((item) => `- ${item}`).join("\n")}`
        : "",
      plan.risks?.length
        ? `风险提示：\n${plan.risks.map((item) => `- ${item}`).join("\n")}`
        : "",
      `预览文件：\n${fileChanges.map((item) => `- [${item.mode || "full"}] ${item.path}：${item.summary}${item.error ? `（注意：${item.error}）` : ""}`).join("\n")}`,
      "",
      "请在右侧面板点击“确认写入”或“取消预览”。"
    ].join("\n");
  }

  private composeExecutionSummary(
    plan: AgentTaskPlan,
    appliedChanges: AgentFileChange[],
    failedChanges: AgentFileChange[],
    verificationReport?: VerificationReport
  ): string {
    return [
      "Agent 自动执行已完成。",
      "",
      `计划摘要：${plan.summary}`,
      appliedChanges.length
        ? `已写入文件：\n${appliedChanges.map((item) => `- [${item.mode || "full"}] ${item.path}：${item.summary}`).join("\n")}`
        : "本次没有成功写入文件。",
      failedChanges.length
        ? `失败项：\n${failedChanges.map((item) => `- ${item.path}：${item.error || "执行失败"}`).join("\n")}`
        : "",
      verificationReport
        ? this.formatVerificationReport(verificationReport)
        : "",
      plan.verification.length
        ? `建议验证：\n${plan.verification.map((item) => `- ${item}`).join("\n")}`
        : ""
    ]
      .filter(Boolean)
      .join("\n");
  }

  private formatVerificationReport(report: VerificationReport): string {
    return [
      `自动验证：${report.summary}`,
      report.commands.length
        ? report.commands.map((item) => [
            `- ${item.label}：${item.status}${typeof item.exitCode === "number" ? ` (exit ${item.exitCode})` : ""}`,
            item.output ? `  输出摘要：${this.truncateText(item.output, 260)}` : ""
          ].filter(Boolean).join("\n"))
            .join("\n")
        : "- 未执行具体命令"
    ].join("\n");
  }

  private buildConversationBlock(history: ChatMessage[]): string {
    const items = history
      .filter((item) => item.role !== "system")
      .slice(-6)
      .map((item) => `${item.role === "user" ? "用户" : "助手"}：${item.content}`);

    if (!items.length) {
      return "";
    }

    return [
      "最近会话：",
      ...items
    ].join("\n");
  }

  private buildRetrievedFilesBlock(files: ProjectSearchResult[]): string {
    if (!files.length) {
      return "";
    }

    return [
      "检索到的相关项目片段：",
      ...files.slice(0, 5).map((item, index) => [
        `## 检索结果 ${index + 1}`,
        `路径：${item.path}`,
        item.startLine && item.endLine
          ? `行号：${item.startLine}-${item.endLine}`
          : "",
        item.language ? `语言：${item.language}` : "",
        "片段：",
        "```",
        item.content || item.excerpt,
        "```"
      ]
        .filter(Boolean)
        .join("\n"))
    ].join("\n\n");
  }

  private buildTargetFilesBlock(files: WorkspaceContextFile[]): string {
    if (!files.length) {
      return "当前目标文件均不存在，将按 create 处理。";
    }

    return [
      "当前目标文件快照：",
      ...files.map((item) => [
        `## ${item.relativePath}`,
        `语言：${item.language}`,
        item.truncated ? "注意：内容已截断。" : "",
        "```",
        item.content,
        "```"
      ]
        .filter(Boolean)
        .join("\n"))
    ].join("\n\n");
  }

  private async readTargetFiles(fileChanges: AgentFileChangePlan[]): Promise<WorkspaceContextFile[]> {
    const targets = [...new Set(fileChanges.map((item) => item.path))];
    return this.workspaceContextManager.readWorkspaceFiles(targets, 18000);
  }

  private normalizeFileChange(input: unknown): AgentFileChangePlan | undefined {
    if (!input || typeof input !== "object") {
      return undefined;
    }

    const record = input as Record<string, unknown>;
    const path = this.normalizeWorkspacePath(String(record.path || ""));
    if (!path) {
      return undefined;
    }

    return {
      path,
      action: this.normalizeAction(record.action),
      summary: String(record.summary || "更新该文件").trim(),
      language: typeof record.language === "string" ? record.language.trim() || undefined : undefined
    };
  }

  private normalizeAction(input: unknown): "create" | "update" | "delete" {
    const action = String(input || "update").trim().toLowerCase();
    if (action === "create" || action === "delete") {
      return action;
    }
    return "update";
  }

  private normalizeWorkspacePath(input: string): string | undefined {
    const normalized = input
      .replace(/\\/g, "/")
      .replace(/^\/+/, "")
      .trim();

    if (!normalized || normalized.includes("..")) {
      return undefined;
    }

    return normalized;
  }

  private truncateText(input: string, maxLength: number): string {
    const text = input.replace(/\s+/g, " ").trim();
    if (text.length <= maxLength) {
      return text;
    }
    return `${text.slice(0, maxLength - 3)}...`;
  }
}
