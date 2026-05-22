"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.ThreadStore = void 0;
const THREAD_STORE_KEY = "multiModelAi.chatThreads";
const ACTIVE_THREAD_KEY = "multiModelAi.activeThreadId";
class ThreadStore {
    context;
    constructor(context) {
        this.context = context;
    }
    getThreads() {
        return this.sanitize(this.context.workspaceState.get(THREAD_STORE_KEY, []));
    }
    getActiveThreadId() {
        return this.context.workspaceState.get(ACTIVE_THREAD_KEY);
    }
    async saveThreads(threads) {
        await this.context.workspaceState.update(THREAD_STORE_KEY, this.sanitize(threads));
    }
    async saveActiveThreadId(threadId) {
        await this.context.workspaceState.update(ACTIVE_THREAD_KEY, this.sanitize(threadId));
    }
    async upsertThread(input) {
        const threads = this.getThreads();
        const now = Date.now();
        const existing = threads.find((thread) => thread.id === input.id);
        const snapshot = existing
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
    async deleteThread(threadId) {
        const next = this.getThreads().filter((thread) => thread.id !== threadId);
        await this.saveThreads(next);
        if (this.getActiveThreadId() === threadId) {
            await this.saveActiveThreadId(next[0]?.id);
        }
    }
    sanitize(value) {
        return JSON.parse(JSON.stringify(value));
    }
}
exports.ThreadStore = ThreadStore;
//# sourceMappingURL=thread-store.js.map