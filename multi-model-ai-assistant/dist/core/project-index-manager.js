"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.ProjectIndexManager = void 0;
const QUERY_SYNONYMS = {
    auth: ["permission", "role", "access", "authorization", "acl", "认证", "权限"],
    permission: ["auth", "role", "access", "acl", "authorize", "权限"],
    role: ["permission", "auth", "access", "acl", "角色"],
    access: ["permission", "auth", "role", "acl", "访问"],
    login: ["signin", "auth", "authentication", "登录", "认证"],
    user: ["account", "member", "用户", "账号"],
    route: ["router", "api", "endpoint", "路由"],
    config: ["settings", "env", "配置", "设置"],
    service: ["manager", "provider", "服务"],
    test: ["spec", "jest", "vitest", "单测", "测试"],
    database: ["db", "repository", "dao", "sql", "数据库"],
    cache: ["redis", "缓存"],
    权限: ["permission", "auth", "role", "access", "acl"],
    认证: ["auth", "authentication", "login", "signin"],
    登录: ["login", "signin", "auth", "authentication"],
    用户: ["user", "account", "member"],
    路由: ["route", "router", "api", "endpoint"],
    配置: ["config", "settings", "env"],
    测试: ["test", "spec", "jest", "vitest"],
    数据库: ["database", "db", "repository", "dao", "sql"],
    缓存: ["cache", "redis"]
};
class ProjectIndexManager {
    workspaceContextManager;
    indexedFiles = [];
    indexedChunks = [];
    lastBuiltAt;
    constructor(workspaceContextManager) {
        this.workspaceContextManager = workspaceContextManager;
    }
    async rebuildIndex(limit = 400) {
        const files = await this.workspaceContextManager.listProjectFiles(limit);
        const next = [];
        for (const file of files) {
            try {
                const data = await this.workspaceContextManager.readWorkspaceFile(file, 12000);
                next.push({
                    path: data.relativePath,
                    language: data.language,
                    content: data.content,
                    tokens: this.tokenize([data.relativePath, data.content].join("\n"))
                });
            }
            catch {
                continue;
            }
        }
        this.indexedFiles = next;
        this.indexedChunks = next.flatMap((file) => this.createChunks(file));
        this.lastBuiltAt = Date.now();
        return this.getStatus();
    }
    getStatus() {
        return {
            indexed: this.indexedFiles.length > 0,
            fileCount: this.indexedFiles.length,
            chunkCount: this.indexedChunks.length,
            lastBuiltAt: this.lastBuiltAt,
            stale: Boolean(this.lastBuiltAt && Date.now() - this.lastBuiltAt > 10 * 60 * 1000)
        };
    }
    async ensureIndex(limit = 400) {
        if (!this.indexedFiles.length) {
            return this.rebuildIndex(limit);
        }
        return this.getStatus();
    }
    search(query, limit = 8) {
        const tokens = this.expandQueryTokens(this.tokenize(query));
        if (!tokens.length) {
            return [];
        }
        const queryText = query.trim().toLowerCase();
        const queryNgrams = this.buildNgrams(queryText);
        const byPath = new Map();
        for (const chunk of this.indexedChunks) {
            const score = this.scoreChunk(chunk, tokens, queryText, queryNgrams);
            if (score <= 0) {
                continue;
            }
            const existing = byPath.get(chunk.path);
            if (existing && existing.score >= score) {
                continue;
            }
            byPath.set(chunk.path, {
                path: chunk.path,
                score,
                excerpt: chunk.excerpt,
                language: chunk.language,
                content: chunk.content,
                startLine: chunk.startLine,
                endLine: chunk.endLine
            });
        }
        return [...byPath.values()]
            .sort((a, b) => b.score - a.score)
            .slice(0, limit);
    }
    tokenize(text) {
        const expanded = text
            .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
            .replace(/[./\\]/g, " ");
        return expanded
            .toLowerCase()
            .split(/[^a-z0-9_\-\u4e00-\u9fa5]+/i)
            .map((item) => item.trim())
            .filter(Boolean);
    }
    extractExcerpt(content, tokens) {
        const lower = content.toLowerCase();
        const token = tokens.find((item) => lower.includes(item));
        if (!token) {
            return content.slice(0, 180);
        }
        const index = lower.indexOf(token);
        const start = Math.max(0, index - 60);
        const end = Math.min(content.length, index + 120);
        return content.slice(start, end).replace(/\s+/g, " ").trim();
    }
    createChunks(file) {
        const lines = file.content.split(/\r?\n/);
        const chunks = [];
        const step = 48;
        const size = 72;
        if (!lines.length) {
            return [];
        }
        for (let index = 0; index < lines.length; index += step) {
            const chunkLines = lines.slice(index, index + size);
            const content = chunkLines.join("\n").trim();
            if (!content) {
                continue;
            }
            const excerpt = this.extractExcerpt(content, this.tokenize(file.path));
            const normalized = this.normalizeForSimilarity(`${file.path}\n${content}`);
            chunks.push({
                id: `${file.path}:${index + 1}`,
                path: file.path,
                language: file.language,
                content,
                excerpt,
                tokens: this.tokenize(`${file.path}\n${content}`),
                pathTokens: this.tokenize(file.path),
                startLine: index + 1,
                endLine: Math.min(lines.length, index + chunkLines.length),
                normalized,
                normalizedPath: this.normalizeForSimilarity(file.path),
                ngrams: this.buildNgrams(normalized)
            });
            if (index + size >= lines.length) {
                break;
            }
        }
        return chunks;
    }
    expandQueryTokens(tokens) {
        const expanded = new Set();
        for (const token of tokens) {
            expanded.add(token);
            for (const synonym of QUERY_SYNONYMS[token] ?? []) {
                expanded.add(synonym.toLowerCase());
            }
        }
        return [...expanded];
    }
    scoreChunk(chunk, tokens, queryText, queryNgrams) {
        let score = 0;
        for (const token of tokens) {
            const matchCount = chunk.tokens.filter((item) => item === token).length;
            const pathMatchCount = chunk.pathTokens.filter((item) => item === token).length;
            score += matchCount * 6;
            score += pathMatchCount * 10;
            if (chunk.normalized.includes(token)) {
                score += 3;
            }
            if (chunk.normalizedPath.includes(token)) {
                score += 5;
            }
        }
        if (queryText && (chunk.normalized.includes(queryText) || chunk.normalizedPath.includes(queryText))) {
            score += 18;
        }
        const similarity = this.computeNgramSimilarity(queryNgrams, chunk.ngrams);
        score += similarity * 40;
        return Number(score.toFixed(2));
    }
    normalizeForSimilarity(text) {
        return text
            .toLowerCase()
            .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
            .replace(/\s+/g, " ")
            .trim();
    }
    buildNgrams(text) {
        const compact = this.normalizeForSimilarity(text).replace(/\s+/g, "");
        const ngrams = new Set();
        if (compact.length <= 2) {
            if (compact) {
                ngrams.add(compact);
            }
            return ngrams;
        }
        for (let index = 0; index < compact.length - 1; index += 1) {
            ngrams.add(compact.slice(index, index + 2));
        }
        return ngrams;
    }
    computeNgramSimilarity(left, right) {
        if (!left.size || !right.size) {
            return 0;
        }
        let overlap = 0;
        for (const token of left) {
            if (right.has(token)) {
                overlap += 1;
            }
        }
        return overlap / Math.max(left.size, right.size);
    }
}
exports.ProjectIndexManager = ProjectIndexManager;
//# sourceMappingURL=project-index-manager.js.map