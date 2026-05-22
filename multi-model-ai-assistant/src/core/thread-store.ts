import * as vscode from "vscode";
import {
  AgentExecutionState,
  AgentMode,
  ChatSessionMessage,
  ChatThreadSnapshot,
  ThreadContextItem
} from "../types";

const THREAD_STORE_KEY = "multiModelAi.chatThreads";
const ACTIVE_THREAD_KEY = "multiModelAi.activeThreadId";

export class ThreadStore {
  public constructor(private readonly context: vscode.ExtensionContext) {}

  public getThreads(): ChatThreadSnapshot[] {
    return this.sanitize(this.context.workspaceState.get<ChatThreadSnapshot[]>(THREAD_STORE_KEY, []));
  }

  public getActiveThreadId(): string | undefined {
    return this.context.workspaceState.get<string | undefined>(ACTIVE_THREAD_KEY);
  }

  public async saveThreads(threads: ChatThreadSnapshot[]): Promise<void> {
    await this.context.workspaceState.update(THREAD_STORE_KEY, this.sanitize(threads));
  }

  public async saveActiveThreadId(threadId: string | undefined): Promise<void> {
    await this.context.workspaceState.update(ACTIVE_THREAD_KEY, this.sanitize(threadId));
  }

  public async upsertThread(input: {
    id: string;
    title: string;
    messages: ChatSessionMessage[];
    threadContextItems: ThreadContextItem[];
    agentMode: AgentMode;
    executionState?: AgentExecutionState;
  }): Promise<ChatThreadSnapshot> {
    const threads = this.getThreads();
    const now = Date.now();
    const existing = threads.find((thread) => thread.id === input.id);

    const snapshot: ChatThreadSnapshot = existing
      ? {
          ...existing,
          ...input,
          updatedAt: now
        }
      : {
          ...input,
          createdAt: now,
          updatedAt: now
        };

    const next = [snapshot, ...threads.filter((thread) => thread.id !== input.id)]
      .sort((a, b) => b.updatedAt - a.updatedAt)
      .slice(0, 50);

    await this.saveThreads(next);
    await this.saveActiveThreadId(snapshot.id);
    return snapshot;
  }

  public async deleteThread(threadId: string): Promise<void> {
    const next = this.getThreads().filter((thread) => thread.id !== threadId);
    await this.saveThreads(next);

    if (this.getActiveThreadId() === threadId) {
      await this.saveActiveThreadId(next[0]?.id);
    }
  }

  private sanitize<T>(value: T): T {
    return JSON.parse(JSON.stringify(value)) as T;
  }
}
