import * as vscode from "vscode";
import {
  AGENT_MODE_SYSTEM_PROMPTS,
  FEATURE_SYSTEM_PROMPT
} from "../constant/model";
import { ModelManager } from "../core/model-manager";
import { WorkspaceContextManager } from "../core/workspace-context-manager";
import { WorkspaceRulesManager } from "../core/workspace-rules-manager";
import {
  AgentExecutionState,
  AgentMode,
  ChatMessage,
  ChatRole,
  ChatSessionMessage,
  ChatThreadSnapshot,
  EngineeringTaskBrief,
  ModelType,
  ProjectSearchResult,
  ThreadContextItem
} from "../types";
import {
  buildChatPrompt,
  buildEngineeringTaskBriefMessage,
  buildProjectSearchContextMessage,
  buildThreadContextSystemPrompt,
  buildWorkspaceRulesSystemPrompt,
  buildWorkspaceSummaryMessage
} from "../utils/prompt-builder";
import {
  analyzeEngineeringTask,
  createAutoProjectRetrievalPlan,
  mergeAutoProjectResults
} from "../utils/auto-project-context";
import { ThreadStore } from "../core/thread-store";
import { ProjectIndexManager } from "../core/project-index-manager";
import { AgentExecutionManager } from "../core/agent-execution-manager";
import { AgentTaskRunner } from "../core/agent-task-runner";

export interface ChatViewBridge {
  id: string;
  postMessage(message: unknown): Thenable<boolean>;
}

export class ChatSessionController {
  private readonly bridges = new Map<string, ChatViewBridge>();
  private threads: ChatThreadSnapshot[] = [];
  private activeThreadId: string;

  public constructor(
    private readonly modelManager: ModelManager,
    private readonly workspaceRulesManager: WorkspaceRulesManager,
    private readonly workspaceContextManager: WorkspaceContextManager,
    private readonly threadStore: ThreadStore,
    private readonly projectIndexManager: ProjectIndexManager,
    private readonly agentExecutionManager: AgentExecutionManager,
    private readonly agentTaskRunner: AgentTaskRunner
  ) {
    this.threads = this.threadStore.getThreads();
    this.activeThreadId =
      this.threadStore.getActiveThreadId() ??
      this.threads[0]?.id ??
      this.createId();

    if (!this.threads.length) {
      this.threads = [this.createEmptyThread(this.activeThreadId)];
    }
  }

  public registerBridge(bridge: ChatViewBridge): void {
    this.bridges.set(bridge.id, bridge);
    void this.postBootstrapTo(bridge);
  }

  public unregisterBridge(id: string): void {
    this.bridges.delete(id);
  }

  public async onSettingsChanged(): Promise<void> {
    await this.broadcastBootstrap();
  }

  public async clearChat(): Promise<void> {
    const thread = this.getActiveThread();
    if (thread.executionState?.runId) {
      this.agentTaskRunner.discardPendingRun(thread.executionState.runId);
    }
    thread.messages.splice(0, thread.messages.length);
    thread.executionState = undefined;
    await this.persistActiveThread();
    await this.broadcast({ type: "chat-cleared" });
  }

  public async newChat(): Promise<void> {
    const nextId = this.createId();
    const thread = this.createEmptyThread(nextId);
    this.threads.unshift(thread);
    this.activeThreadId = nextId;
    await this.threadStore.saveThreads(this.threads);
    await this.threadStore.saveActiveThreadId(this.activeThreadId);
    await this.broadcast({ type: "thread-reset" });
    await this.broadcastBootstrap();
  }

  public getHistory(): ChatSessionMessage[] {
    return [...this.getActiveThread().messages];
  }

  public getThreadContextItems(): ThreadContextItem[] {
    return [...this.getActiveThread().threadContextItems];
  }

  public getAgentMode(): AgentMode {
    return this.getActiveThread().agentMode;
  }

  public getThreadContextPrompt(): string | undefined {
    const text = buildThreadContextSystemPrompt(this.getActiveThread().threadContextItems);
    return text || undefined;
  }

  public getWorkspaceSummaryPrompt(): string | undefined {
    const autoContext = this.workspaceContextManager.getAutoContext();
    if (
      !autoContext.workspaceFolders.length &&
      !autoContext.activeFile &&
      !autoContext.openFiles.length &&
      !autoContext.recentFiles.length
    ) {
      return undefined;
    }
    return buildWorkspaceSummaryMessage(autoContext);
  }

  public getAutoProjectContextPrompt(relatedFiles: ProjectSearchResult[]): string | undefined {
    const text = buildProjectSearchContextMessage(relatedFiles);
    return text || undefined;
  }

  public async sendPrompt(prompt: string): Promise<void> {
    const text = prompt.trim();
    if (!text) {
      return;
    }

    const modelConfigError = this.modelManager.validateModelConfig();
    if (modelConfigError) {
      throw new Error(`${modelConfigError} 请先在 ZLModel AI 设置中完成配置。`);
    }

    const id = this.createId();
    const userMessage: ChatSessionMessage = {
      id,
      role: "user",
      content: text,
      timestamp: Date.now()
    };
    const thread = this.getActiveThread();
    thread.messages.push(userMessage);
    thread.title = this.deriveThreadTitle(thread.messages);
    await this.persistActiveThread();
    await this.broadcastBootstrap();

    const assistantId = this.createId();
    await this.broadcast({
      type: "assistant-stream-start",
      payload: { id: assistantId }
    });

    const taskBrief = analyzeEngineeringTask(text);
    const relatedFiles = await this.prepareExecutionContext(text, taskBrief);
    const history = await this.buildHistoryForModel(relatedFiles, taskBrief);

    try {
      const currentState =
        thread.executionState ?? this.agentExecutionManager.createInitialState("开始执行");
      let content = "";

      if (thread.agentMode === "chat") {
        thread.executionState = this.agentExecutionManager.updatePhase(
          currentState,
          "responding",
          "模型正在结合项目上下文生成结果",
          {
            relatedFiles,
            taskBrief
          }
        );
        await this.persistActiveThread();
        await this.broadcastExecutionState();

        content = await this.modelManager.streamChat(history, {
          onChunk: (chunk) => {
            void this.broadcast({
              type: "assistant-stream-chunk",
              payload: { id: assistantId, chunk }
            });
          }
        });
      } else {
        const runResult = await this.agentTaskRunner.run(
          {
            prompt: text,
            agentMode: thread.agentMode,
            conversationHistory: history,
            projectRules: await this.workspaceRulesManager.readRules(),
            workspaceSummary: this.getWorkspaceSummaryPrompt(),
            threadContext: this.getThreadContextPrompt(),
            relatedFiles,
            taskBrief,
            initialState: currentState
          },
          {
            onStateChange: async (state) => {
              thread.executionState = state;
              await this.persistActiveThread();
              await this.broadcastExecutionState();
            }
          }
        );

        content = runResult.assistantMessage;
        thread.executionState = runResult.executionState;
        await this.broadcast({
          type: "assistant-stream-chunk",
          payload: { id: assistantId, chunk: content }
        });
      }

      thread.messages.push({
        id: assistantId,
        role: "assistant",
        content,
        timestamp: Date.now()
      });
      if (thread.agentMode === "chat") {
        thread.executionState = this.agentExecutionManager.markCompleted(
          thread.executionState ?? this.agentExecutionManager.createInitialState("执行完成"),
          relatedFiles,
          undefined,
          {
            finalReport: content
          }
        );
      }
      await this.persistActiveThread();
      await this.broadcast({
        type: "assistant-stream-end",
        payload: { id: assistantId, content }
      });
      await this.broadcastExecutionState();
    } catch (error) {
      const content = error instanceof Error ? error.message : String(error);
      thread.messages.push({
        id: assistantId,
        role: "assistant",
        content,
        timestamp: Date.now()
      });
      thread.executionState = this.agentExecutionManager.updatePhase(
        thread.executionState ?? this.agentExecutionManager.createInitialState("执行失败"),
        "error",
        "执行失败",
        {
          error: content
        }
      );
      await this.persistActiveThread();
      await this.broadcast({
        type: "assistant-stream-error",
        payload: { id: assistantId, content }
      });
      await this.broadcastExecutionState();
    }
  }

  public async addContextAndAsk(input: string): Promise<void> {
    await this.sendPrompt(buildChatPrompt(input));
  }

  public async appendLocalMessage(
    role: Exclude<ChatRole, "system">,
    content: string
  ): Promise<void> {
    const thread = this.getActiveThread();
    thread.messages.push({
      id: this.createId(),
      role,
      content,
      timestamp: Date.now()
    });
    thread.title = this.deriveThreadTitle(thread.messages);
    await this.persistActiveThread();
    await this.broadcastBootstrap();
  }

  public async appendExchange(prompt: string, response: string): Promise<void> {
    await this.appendLocalMessage("user", prompt);
    await this.appendLocalMessage("assistant", response);
  }

  public async setAgentMode(mode: AgentMode): Promise<void> {
    const thread = this.getActiveThread();
    thread.agentMode = mode;
    await this.persistActiveThread();
    await this.broadcast({
      type: "agent-mode-changed",
      payload: { mode }
    });
    await this.broadcastBootstrap();
  }

  public async addThreadContext(
    item: Omit<ThreadContextItem, "id" | "timestamp">
  ): Promise<void> {
    const thread = this.getActiveThread();
    const duplicateIndex = thread.threadContextItems.findIndex((existing) =>
      existing.type === item.type &&
      existing.title === item.title &&
      existing.content === item.content
    );

    const nextItem: ThreadContextItem = {
      ...item,
      id: this.createId(),
      timestamp: Date.now()
    };

    if (duplicateIndex >= 0) {
      thread.threadContextItems.splice(duplicateIndex, 1, nextItem);
    } else {
      thread.threadContextItems.push(nextItem);
    }

    await this.persistActiveThread();
    await this.broadcast({
      type: "thread-context-updated",
      payload: {
        items: thread.threadContextItems
      }
    });
    await this.broadcastBootstrap();
  }

  public async removeThreadContext(id: string): Promise<void> {
    const thread = this.getActiveThread();
    const next = thread.threadContextItems.filter((item) => item.id !== id);
    if (next.length === thread.threadContextItems.length) {
      return;
    }

    thread.threadContextItems.splice(0, thread.threadContextItems.length, ...next);
    await this.persistActiveThread();
    await this.broadcast({
      type: "thread-context-updated",
      payload: {
        items: thread.threadContextItems
      }
    });
    await this.broadcastBootstrap();
  }

  public async clearThreadContext(): Promise<void> {
    const thread = this.getActiveThread();
    thread.threadContextItems.splice(0, thread.threadContextItems.length);
    await this.persistActiveThread();
    await this.broadcast({
      type: "thread-context-updated",
      payload: {
        items: thread.threadContextItems
      }
    });
    await this.broadcastBootstrap();
  }

  public getThreads(): ChatThreadSnapshot[] {
    return [...this.threads];
  }

  public getExecutionState(): AgentExecutionState | undefined {
    return this.getActiveThread().executionState;
  }

  public async rebuildProjectIndex(): Promise<void> {
    const status = await this.projectIndexManager.rebuildIndex();
    await this.broadcast({
      type: "index-status-updated",
      payload: {
        indexStatus: status
      }
    });
    await this.broadcastBootstrap();
  }

  public searchProjectIndex(query: string): ProjectSearchResult[] {
    return this.projectIndexManager.search(query);
  }

  public async switchThread(threadId: string): Promise<void> {
    const target = this.threads.find((thread) => thread.id === threadId);
    if (!target) {
      throw new Error("未找到指定会话线程。");
    }

    this.activeThreadId = threadId;
    await this.threadStore.saveActiveThreadId(threadId);
    await this.broadcastBootstrap();
  }

  public async deleteThread(threadId: string): Promise<void> {
    if (this.threads.length <= 1) {
      throw new Error("至少保留一个会话线程。");
    }

    const target = this.threads.find((thread) => thread.id === threadId);
    if (target?.executionState?.runId) {
      this.agentTaskRunner.discardPendingRun(target.executionState.runId);
    }

    this.threads = this.threads.filter((thread) => thread.id !== threadId);
    if (this.activeThreadId === threadId) {
      this.activeThreadId = this.threads[0].id;
    }

    await this.threadStore.saveThreads(this.threads);
    await this.threadStore.saveActiveThreadId(this.activeThreadId);
    await this.broadcastBootstrap();
  }

  public async undoMessage(messageId: string): Promise<void> {
    const thread = this.getActiveThread();
    const messageIndex = thread.messages.findIndex((msg) => msg.id === messageId);
    
    if (messageIndex === -1) {
      throw new Error("未找到指定消息。");
    }

    const message = thread.messages[messageIndex];
    if (message.role !== "user") {
      throw new Error("只能撤回用户消息。");
    }

    const nextIndex = messageIndex + 1;
    if (nextIndex < thread.messages.length && thread.messages[nextIndex].role === "assistant") {
      thread.messages.splice(messageIndex, 2);
    } else {
      thread.messages.splice(messageIndex, 1);
    }

    thread.title = this.deriveThreadTitle(thread.messages);
    await this.persistActiveThread();
    await this.broadcast({
      type: "message-undone",
      payload: { messageId }
    });
    await this.broadcastBootstrap();
  }

  public async switchModel(type: ModelType): Promise<void> {
    await this.modelManager.switchModel(type);
    await this.broadcast({
      type: "model-changed",
      payload: {
        currentModel: this.modelManager.getCurrentModelType(),
        currentModelLabel: this.modelManager.getCurrentModelLabel(),
        modelOptions: this.modelManager.getModelOptions()
      }
    });
  }

  public async postInfo(message: string): Promise<void> {
    await this.broadcast({
      type: "info",
      payload: { message }
    });
  }

  public async postError(message: string): Promise<void> {
    await this.broadcast({
      type: "error",
      payload: { message }
    });
  }

  public async confirmPendingExecution(): Promise<void> {
    const thread = this.getActiveThread();
    const state = thread.executionState;
    if (!state?.pendingApproval || !state.runId) {
      throw new Error("当前没有待确认的 Agent 改动预览。");
    }

    const assistantId = this.createId();
    await this.broadcast({
      type: "assistant-stream-start",
      payload: { id: assistantId }
    });

    const result = await this.agentTaskRunner.applyPendingRun(state, {
      onStateChange: async (nextState) => {
        thread.executionState = nextState;
        await this.persistActiveThread();
        await this.broadcastExecutionState();
      }
    });

    thread.messages.push({
      id: assistantId,
      role: "assistant",
      content: result.assistantMessage,
      timestamp: Date.now()
    });
    thread.executionState = result.executionState;
    await this.persistActiveThread();
    await this.broadcast({
      type: "assistant-stream-chunk",
      payload: { id: assistantId, chunk: result.assistantMessage }
    });
    await this.broadcast({
      type: "assistant-stream-end",
      payload: { id: assistantId, content: result.assistantMessage }
    });
    await this.broadcastExecutionState();
  }

  public async discardPendingExecution(): Promise<void> {
    const thread = this.getActiveThread();
    const state = thread.executionState;
    if (!state?.runId || !state.pendingApproval) {
      throw new Error("当前没有待取消的 Agent 改动预览。");
    }

    this.agentTaskRunner.discardPendingRun(state.runId);
    thread.executionState = this.agentExecutionManager.updatePhase(
      state,
      "idle",
      "已取消本次 Agent 改动预览",
      {
        pendingApproval: false,
        fileChanges: state.fileChanges.map((item) => ({
          ...item,
          status: item.status === "failed" ? "failed" : "pending"
        }))
      }
    );
    thread.messages.push({
      id: this.createId(),
      role: "assistant",
      content: "已取消本次 Agent 改动预览，未写入任何文件。",
      timestamp: Date.now()
    });
    await this.persistActiveThread();
    await this.broadcastExecutionState();
    await this.broadcastBootstrap();
  }

  private async buildHistoryForModel(
    relatedFiles: ProjectSearchResult[] = [],
    taskBrief?: EngineeringTaskBrief
  ): Promise<ChatMessage[]> {
    const resolvedTaskBrief = taskBrief ?? analyzeEngineeringTask(
      this.getActiveThread().messages.filter((message) => message.role === "user").slice(-1)[0]?.content ?? ""
    );
    const rules = await this.workspaceRulesManager.readRules();
    const autoContext = this.workspaceContextManager.getAutoContext();
    const thread = this.getActiveThread();
    const systemMessages: ChatMessage[] = [
      { role: "system", content: FEATURE_SYSTEM_PROMPT },
      { role: "system", content: AGENT_MODE_SYSTEM_PROMPTS[thread.agentMode] },
      { role: "system", content: buildEngineeringTaskBriefMessage(resolvedTaskBrief) }
    ];

    if (rules) {
      systemMessages.push({
        role: "system",
        content: buildWorkspaceRulesSystemPrompt(rules)
      });
    }

    if (thread.threadContextItems.length) {
      systemMessages.push({
        role: "system",
        content: buildThreadContextSystemPrompt(thread.threadContextItems)
      });
    }

    if (
      autoContext.workspaceFolders.length ||
      autoContext.activeFile ||
      autoContext.openFiles.length ||
      autoContext.recentFiles.length
    ) {
      systemMessages.push({
        role: "system",
        content: buildWorkspaceSummaryMessage(autoContext)
      });
    }

    const autoProjectContext = this.getAutoProjectContextPrompt(relatedFiles);
    if (autoProjectContext) {
      systemMessages.push({
        role: "system",
        content: autoProjectContext
      });
    }

    return [
      ...systemMessages,
      ...this.modelManager.getContextWindowMessages(
        thread.messages
          .filter((message) => message.role !== "system")
          .map((message) => ({
            role: message.role,
            content: message.content
          }))
      )
    ];
  }

  private async postBootstrapTo(bridge: ChatViewBridge): Promise<void> {
    await bridge.postMessage(this.toSerializableMessage({
      type: "bootstrap",
      payload: {
        messages: this.getActiveThread().messages,
        threadContextItems: this.getActiveThread().threadContextItems,
        agentMode: this.getActiveThread().agentMode,
        currentModel: this.modelManager.getCurrentModelType(),
        currentModelLabel: this.modelManager.getCurrentModelLabel(),
        modelOptions: this.modelManager.getModelOptions(),
        threads: this.threads,
        activeThreadId: this.activeThreadId,
        executionState: this.getActiveThread().executionState,
        indexStatus: this.projectIndexManager.getStatus()
      }
    }));
  }

  private async broadcastBootstrap(): Promise<void> {
    await this.broadcast(this.toSerializableMessage({
      type: "bootstrap",
      payload: {
        messages: this.getActiveThread().messages,
        threadContextItems: this.getActiveThread().threadContextItems,
        agentMode: this.getActiveThread().agentMode,
        currentModel: this.modelManager.getCurrentModelType(),
        currentModelLabel: this.modelManager.getCurrentModelLabel(),
        modelOptions: this.modelManager.getModelOptions(),
        threads: this.threads,
        activeThreadId: this.activeThreadId,
        executionState: this.getActiveThread().executionState,
        indexStatus: this.projectIndexManager.getStatus()
      }
    }));
  }

  private async broadcast(message: unknown): Promise<void> {
    const serializableMessage = this.toSerializableMessage(message);
    await Promise.all(
      [...this.bridges.values()].map(async (bridge) => {
        try {
          await bridge.postMessage(serializableMessage);
        } catch {
          return;
        }
      })
    );
  }

  private createId(): string {
    return `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
  }

  private createEmptyThread(id: string): ChatThreadSnapshot {
    return {
      id,
      title: "新会话",
      messages: [],
      threadContextItems: [],
      agentMode: "chat",
      createdAt: Date.now(),
      updatedAt: Date.now()
    };
  }

  private getActiveThread(): ChatThreadSnapshot {
    let thread = this.threads.find((item) => item.id === this.activeThreadId);
    if (!thread) {
      thread = this.createEmptyThread(this.activeThreadId);
      this.threads.unshift(thread);
    }
    return thread;
  }

  private deriveThreadTitle(messages: ChatSessionMessage[]): string {
    const firstUser = messages.find((message) => message.role === "user");
    return firstUser?.content.slice(0, 30) || "新会话";
  }

  private async persistActiveThread(): Promise<void> {
    const thread = this.getActiveThread();
    await this.threadStore.upsertThread({
      id: thread.id,
      title: thread.title,
      messages: thread.messages,
      threadContextItems: thread.threadContextItems,
      agentMode: thread.agentMode,
      executionState: thread.executionState
    });
    this.threads = this.threadStore.getThreads();
    this.activeThreadId = this.threadStore.getActiveThreadId() ?? this.activeThreadId;
  }

  private async prepareExecutionContext(
    prompt: string,
    taskBrief: EngineeringTaskBrief
  ): Promise<ProjectSearchResult[]> {
    const thread = this.getActiveThread();
    const isChatMode = thread.agentMode === "chat";
    const retrievalPlan = createAutoProjectRetrievalPlan(prompt, isChatMode);
    const retrievingSummary = isChatMode
      ? "正在检索与当前问题相关的工作区上下文"
      : "正在检索项目相关文件";
    const baseState = isChatMode
      ? this.agentExecutionManager.createInitialState("开始检索项目上下文")
      : thread.executionState ?? this.agentExecutionManager.createInitialState("开始检索项目上下文");

    thread.executionState = this.agentExecutionManager.updatePhase(
      baseState,
      "retrieving",
      retrievingSummary
    );
    await this.persistActiveThread();
    await this.broadcastExecutionState();

    await this.projectIndexManager.ensureIndex();
    const autoContext = this.workspaceContextManager.getAutoContext();
    const projectFiles = await this.workspaceContextManager.listProjectFiles(300);
    const searchResults = this.projectIndexManager.search(prompt, retrievalPlan.searchLimit);
    const mergedFiles = mergeAutoProjectResults({
      prompt,
      autoContext,
      projectFiles,
      searchResults,
      plan: retrievalPlan
    });
    const relatedFiles = await this.hydrateProjectContextFiles(mergedFiles);

    const summary = isChatMode
      ? relatedFiles.length
        ? `已自动带入 ${relatedFiles.length} 个工作区上下文片段，正在生成回答`
        : "未检索到明显相关文件，正在基于工作区摘要生成回答"
      : thread.agentMode === "builder-mcp"
        ? "正在为当前需求生成任务计划与改动方案"
        : "正在准备执行计划";

    thread.executionState = this.agentExecutionManager.updatePhase(
      thread.executionState,
      isChatMode ? "responding" : "planning",
      summary,
      {
        relatedFiles,
        taskBrief
      }
    );
    await this.persistActiveThread();
    await this.broadcastExecutionState();

    return relatedFiles;
  }

  private async hydrateProjectContextFiles(
    relatedFiles: ProjectSearchResult[]
  ): Promise<ProjectSearchResult[]> {
    const output: ProjectSearchResult[] = [];

    for (const item of relatedFiles) {
      if (item.content?.trim()) {
        output.push(item);
        continue;
      }

      try {
        const file = await this.workspaceContextManager.readWorkspaceFile(item.path, 12000);
        output.push({
          ...item,
          language: item.language || file.language,
          content: file.content,
          excerpt: item.excerpt || file.content.slice(0, 180)
        });
      } catch {
        output.push(item);
      }
    }

    return output;
  }

  private async broadcastExecutionState(): Promise<void> {
    await this.broadcast({
      type: "execution-state-updated",
      payload: {
        executionState: this.getActiveThread().executionState
      }
    });
  }

  private toSerializableMessage<T>(message: T): T {
    return JSON.parse(
      JSON.stringify(message, (_key, value) => {
        if (typeof value === "bigint") {
          return value.toString();
        }

        if (value instanceof Map) {
          return Object.fromEntries(value.entries());
        }

        if (value instanceof Set) {
          return [...value.values()];
        }

        return value;
      })
    ) as T;
  }
}
