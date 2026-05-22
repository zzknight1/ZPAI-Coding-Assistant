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
exports.analyzeEngineeringTask = analyzeEngineeringTask;
exports.createAutoProjectRetrievalPlan = createAutoProjectRetrievalPlan;
exports.collectContextCandidatePaths = collectContextCandidatePaths;
exports.mergeAutoProjectResults = mergeAutoProjectResults;
const path = __importStar(require("path"));
const FILE_PATH_PATTERN = /(?:^|[\s"'`(])((?:src|app|lib|packages|server|client|test|tests|docs|scripts|config|examples|media)\/[A-Za-z0-9_./-]+\.[A-Za-z0-9_-]+|[A-Za-z0-9_.-]+\.(?:ts|tsx|js|jsx|json|md|py|java|kt|go|rs|vue|css|scss|html|yaml|yml))(?:$|[\s"'`),:])/g;
function analyzeEngineeringTask(prompt) {
    const normalized = prompt.trim().toLowerCase();
    const compact = normalized.replace(/\s+/g, " ");
    const isDebug = /debug|bug|error|fix|exception|fail|failing|timeout|broken|报错|错误|异常|修复|排查|失败|超时/.test(compact);
    const isReview = /review|audit|security|performance|optimi|scan|审查|审计|安全|性能|优化建议/.test(compact);
    const isRefactor = /refactor|rewrite|cleanup|restructure|extract|rename|重构|整理|拆分|抽取|改造结构/.test(compact);
    const isTest = /test|spec|assert|验证|单测|测试|回归|联调/.test(compact);
    const isPlan = /plan|design|architecture|方案|规划|设计|架构/.test(compact);
    const isExplain = /explain|what|why|how|read|understand|分析|解释|说明|看看|理解|原理/.test(compact);
    const isImplement = /implement|build|create|generate|add|write|scaffold|make|实现|开发|新增|生成|创建|编写|补全/.test(compact);
    let intent = "general";
    if (isDebug) {
        intent = "debug";
    }
    else if (isReview) {
        intent = "review";
    }
    else if (isRefactor) {
        intent = "refactor";
    }
    else if (isTest) {
        intent = "test";
    }
    else if (isPlan) {
        intent = "plan";
    }
    else if (isExplain) {
        intent = "explain";
    }
    else if (isImplement) {
        intent = "implement";
    }
    const shouldGenerateCode = intent === "implement" || intent === "refactor" || intent === "debug";
    const shouldPlan = intent === "implement" || intent === "refactor" || intent === "plan" || intent === "test";
    const shouldVerify = shouldGenerateCode || intent === "test";
    let responseStyle = "direct_answer";
    if (intent === "implement") {
        responseStyle = "code_generation";
    }
    else if (intent === "debug") {
        responseStyle = "diagnostic";
    }
    else if (intent === "review") {
        responseStyle = "review_findings";
    }
    else if (intent === "refactor" || intent === "test") {
        responseStyle = "engineering_walkthrough";
    }
    else if (intent === "plan") {
        responseStyle = "plan";
    }
    const constraints = [];
    if (/不要|别|避免|仅|只|must|should|需要|必须/.test(prompt)) {
        constraints.push("严格遵守用户在当前消息中提出的限制条件。");
    }
    if (/中文|汉语|中文回答/.test(prompt)) {
        constraints.push("优先使用中文输出。");
    }
    if (/不要修改|别改/.test(prompt)) {
        constraints.push("默认先给方案或解释，除非用户明确要求直接改代码。");
    }
    const requestedOutput = [];
    if (shouldGenerateCode) {
        requestedOutput.push("给出可直接落地的代码或文件改动。");
    }
    if (intent === "review") {
        requestedOutput.push("优先输出问题、风险与回归点。");
    }
    if (intent === "debug") {
        requestedOutput.push("说明根因、修复点与验证方式。");
    }
    if (intent === "plan") {
        requestedOutput.push("输出阶段化实施方案与关键文件。");
    }
    if (!requestedOutput.length) {
        requestedOutput.push("直接回答用户问题，并结合项目上下文给出建议。");
    }
    const validationFocus = [];
    if (intent === "implement" || intent === "refactor") {
        validationFocus.push("验证构建、类型检查与关键功能是否受影响。");
    }
    if (intent === "debug") {
        validationFocus.push("验证报错路径和相关调用链已经恢复。");
    }
    if (intent === "review") {
        validationFocus.push("验证潜在风险是否有测试或代码证据支撑。");
    }
    if (intent === "test") {
        validationFocus.push("优先运行已有测试、检查脚本或最接近用户需求的验证命令。");
    }
    if (!validationFocus.length) {
        validationFocus.push("根据项目现有脚本选择最小必要验证。");
    }
    return {
        intent,
        responseStyle,
        summary: summarizePrompt(prompt),
        goal: prompt.trim(),
        constraints,
        requestedOutput,
        validationFocus,
        shouldGenerateCode,
        shouldPlan,
        shouldVerify,
        preferredFileCount: resolvePreferredFileCount(intent),
        relatedPaths: extractLikelyPaths(prompt)
    };
}
function createAutoProjectRetrievalPlan(prompt, isChatMode) {
    const task = analyzeEngineeringTask(prompt);
    if (task.intent === "debug") {
        return {
            promptType: "debug",
            totalLimit: isChatMode ? 8 : 10,
            searchLimit: isChatMode ? 4 : 5,
            activeFileLimit: 1,
            adjacentFileLimit: 2,
            openFileLimit: 1,
            recentFileLimit: 1
        };
    }
    if (task.intent === "review") {
        return {
            promptType: "review",
            totalLimit: isChatMode ? 9 : 10,
            searchLimit: isChatMode ? 5 : 6,
            activeFileLimit: 1,
            adjacentFileLimit: 2,
            openFileLimit: 1,
            recentFileLimit: 1
        };
    }
    if (task.intent === "refactor") {
        return {
            promptType: "refactor",
            totalLimit: isChatMode ? 8 : 10,
            searchLimit: isChatMode ? 4 : 5,
            activeFileLimit: 1,
            adjacentFileLimit: 2,
            openFileLimit: 1,
            recentFileLimit: 1
        };
    }
    if (task.intent === "explain") {
        return {
            promptType: "explain",
            totalLimit: isChatMode ? 7 : 9,
            searchLimit: isChatMode ? 3 : 5,
            activeFileLimit: 1,
            adjacentFileLimit: 2,
            openFileLimit: 1,
            recentFileLimit: 1
        };
    }
    if (task.intent === "implement" || task.intent === "plan" || task.intent === "test") {
        return {
            promptType: task.intent,
            totalLimit: isChatMode ? task.preferredFileCount : task.preferredFileCount + 2,
            searchLimit: isChatMode ? Math.max(4, task.preferredFileCount - 4) : Math.max(5, task.preferredFileCount - 3),
            activeFileLimit: 1,
            adjacentFileLimit: 3,
            openFileLimit: 2,
            recentFileLimit: task.intent === "test" ? 2 : 1
        };
    }
    return {
        promptType: "general",
        totalLimit: isChatMode ? 8 : 10,
        searchLimit: isChatMode ? 4 : 6,
        activeFileLimit: 1,
        adjacentFileLimit: 2,
        openFileLimit: 1,
        recentFileLimit: 1
    };
}
function summarizePrompt(prompt) {
    const text = prompt.trim().replace(/\s+/g, " ");
    if (!text) {
        return "处理当前对话请求";
    }
    return text.length > 60 ? `${text.slice(0, 57)}...` : text;
}
function resolvePreferredFileCount(intent) {
    switch (intent) {
        case "implement":
            return 10;
        case "plan":
            return 9;
        case "test":
            return 8;
        case "review":
            return 8;
        case "debug":
            return 7;
        case "refactor":
            return 8;
        case "explain":
            return 6;
        default:
            return 7;
    }
}
function extractLikelyPaths(prompt) {
    const matches = new Set();
    let match;
    while ((match = FILE_PATH_PATTERN.exec(prompt)) !== null) {
        const value = String(match[1] || "")
            .trim()
            .replace(/^[("'`\s]+/, "")
            .replace(/[)"'`,:;\s]+$/, "")
            .replace(/\\/g, "/");
        if (value) {
            matches.add(value);
        }
    }
    return [...matches].slice(0, 6);
}
function collectContextCandidatePaths(autoContext, projectFiles, plan) {
    const normalizedFiles = [...new Set(projectFiles)];
    const activeFile = autoContext.activeFile;
    const openFiles = autoContext.openFiles ?? [];
    const recentFiles = autoContext.recentFiles ?? [];
    const adjacentFiles = activeFile
        ? rankAdjacentFiles(activeFile, normalizedFiles).slice(0, plan.adjacentFileLimit)
        : [];
    const prioritizedOpenFiles = openFiles
        .filter((item) => item !== activeFile)
        .slice(0, plan.openFileLimit);
    const prioritizedRecentFiles = recentFiles
        .filter((item) => item !== activeFile && !prioritizedOpenFiles.includes(item))
        .slice(0, plan.recentFileLimit);
    const candidates = [];
    if (activeFile) {
        candidates.push({
            path: activeFile,
            baseScore: 10_000,
            source: "active-file",
            reason: "当前活动文件"
        });
    }
    adjacentFiles.forEach((file, index) => {
        candidates.push({
            path: file,
            baseScore: 9_000 - index * 120,
            source: "adjacent-file",
            reason: "与当前活动文件同目录或名称接近"
        });
    });
    prioritizedOpenFiles.forEach((file, index) => {
        candidates.push({
            path: file,
            baseScore: 8_000 - index * 100,
            source: "open-file",
            reason: "当前已打开文件"
        });
    });
    prioritizedRecentFiles.forEach((file, index) => {
        candidates.push({
            path: file,
            baseScore: 7_000 - index * 100,
            source: "recent-file",
            reason: "最近访问文件"
        });
    });
    return dedupeCandidates(candidates);
}
function mergeAutoProjectResults(input) {
    const task = analyzeEngineeringTask(input.prompt);
    const pathToSearchResult = new Map(input.searchResults.map((item) => [item.path, item]));
    const merged = new Map();
    const candidates = collectContextCandidatePaths(input.autoContext, input.projectFiles, input.plan);
    for (const candidate of candidates) {
        const matched = pathToSearchResult.get(candidate.path);
        merged.set(candidate.path, {
            path: candidate.path,
            score: candidate.baseScore + (matched?.score ?? 0),
            excerpt: matched?.excerpt ?? candidate.reason,
            language: matched?.language,
            content: matched?.content,
            startLine: matched?.startLine,
            endLine: matched?.endLine,
            source: candidate.source,
            reason: candidate.reason
        });
    }
    for (const relatedPath of task.relatedPaths) {
        const matched = pathToSearchResult.get(relatedPath);
        merged.set(relatedPath, {
            path: relatedPath,
            score: Math.max(matched?.score ?? 0, 10_500),
            excerpt: matched?.excerpt ?? "用户在当前问题中显式提到了该文件",
            language: matched?.language,
            content: matched?.content,
            startLine: matched?.startLine,
            endLine: matched?.endLine,
            source: matched?.source ?? "project-search",
            reason: "用户在当前问题中显式提到了该文件"
        });
    }
    for (const result of input.searchResults) {
        const existing = merged.get(result.path);
        const mergedResult = {
            ...result,
            source: existing?.source ?? "project-search",
            reason: existing?.reason ?? "根据问题语义检索命中"
        };
        if (existing) {
            merged.set(result.path, {
                ...mergedResult,
                score: Math.max(existing.score, mergedResult.score)
            });
            continue;
        }
        merged.set(result.path, mergedResult);
    }
    return [...merged.values()]
        .sort((left, right) => right.score - left.score)
        .slice(0, input.plan.totalLimit);
}
function rankAdjacentFiles(activeFile, projectFiles) {
    const activeDir = path.posix.dirname(activeFile.replace(/\\/g, "/"));
    const activeBase = path.posix.basename(activeFile.replace(/\\/g, "/"));
    const activeName = activeBase.replace(/\.[^.]+$/, "");
    return projectFiles
        .filter((file) => file !== activeFile)
        .map((file) => {
        const normalized = file.replace(/\\/g, "/");
        const dir = path.posix.dirname(normalized);
        const base = path.posix.basename(normalized);
        const name = base.replace(/\.[^.]+$/, "");
        let score = 0;
        if (dir === activeDir) {
            score += 100;
        }
        else if (dir.startsWith(`${activeDir}/`) || activeDir.startsWith(`${dir}/`)) {
            score += 55;
        }
        if (name === activeName) {
            score += 35;
        }
        else if (name.includes(activeName) || activeName.includes(name)) {
            score += 20;
        }
        return {
            file,
            score
        };
    })
        .filter((item) => item.score > 0)
        .sort((left, right) => right.score - left.score || left.file.localeCompare(right.file))
        .map((item) => item.file);
}
function dedupeCandidates(candidates) {
    const deduped = new Map();
    for (const candidate of candidates) {
        const existing = deduped.get(candidate.path);
        if (!existing || existing.baseScore < candidate.baseScore) {
            deduped.set(candidate.path, candidate);
        }
    }
    return [...deduped.values()].sort((left, right) => right.baseScore - left.baseScore);
}
//# sourceMappingURL=auto-project-context.js.map