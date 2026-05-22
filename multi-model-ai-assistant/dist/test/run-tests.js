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
const assert = __importStar(require("node:assert"));
const fs = __importStar(require("node:fs/promises"));
const os = __importStar(require("node:os"));
const path = __importStar(require("node:path"));
const vscode = __importStar(require("vscode"));
const openai_compatible_1 = require("../core/adapter/openai-compatible");
const agent_execution_manager_1 = require("../core/agent-execution-manager");
const agent_task_runner_1 = require("../core/agent-task-runner");
const project_index_manager_1 = require("../core/project-index-manager");
const thread_store_1 = require("../core/thread-store");
const chat_session_controller_1 = require("../ui/chat-session-controller");
const auto_project_context_1 = require("../utils/auto-project-context");
const prompt_builder_1 = require("../utils/prompt-builder");
const project_scaffold_1 = require("../features/project-scaffold");
const project_plan_1 = require("../features/project-plan");
const workspace_rules_manager_1 = require("../core/workspace-rules-manager");
const settings_1 = require("../config/settings");
const register_commands_1 = require("../command/register-commands");
function createRuntimeConfig() {
    return {
        type: "openai",
        apiKey: "test-key",
        baseUrl: "https://example.com/v1",
        modelName: "gpt-test",
        commonParams: {
            temperature: 0.7,
            maxTokens: 1024,
            contextCount: 10,
            requestTimeoutMs: 1000
        }
    };
}
async function testInvocationContextBlock() {
    const output = (0, prompt_builder_1.buildInvocationContextBlock)({
        projectRules: "必须使用 TypeScript",
        workspaceSummary: "工作区：demo",
        threadContext: "文件：src/index.ts"
    });
    assert.match(output, /TypeScript/);
    assert.match(output, /工作区：demo/);
    assert.match(output, /src\/index\.ts/);
}
async function testParseCodexOpenAiFallback() {
    const result = (0, settings_1.parseCodexOpenAiFallback)([
        'model_provider = "custom"',
        'model = "gpt-5.4"',
        "",
        "[model_providers.custom]",
        'wire_api = "responses"',
        "requires_openai_auth = true",
        'base_url = "https://ai.input.im/v1"'
    ].join("\n"), JSON.stringify({
        auth_mode: "apikey",
        OPENAI_API_KEY: "sk-test"
    }));
    assert.equal(result?.apiKey, "sk-test");
    assert.equal(result?.baseUrl, "https://ai.input.im/v1");
    assert.equal(result?.modelName, "gpt-5.4");
    assert.equal(result?.apiStyle, "responses");
}
async function testSettingsManagerIgnoresNonCloneableConfigShapes() {
    const workspaceAny = vscode.workspace;
    const originalGetConfiguration = workspaceAny.getConfiguration;
    class NonCloneableHolder {
        value = "openai";
        fn = () => "nope";
    }
    try {
        workspaceAny.getConfiguration = (section) => {
            if (!section) {
                return {
                    get: (key) => {
                        if (key === "multiModelAi") {
                            return {
                                defaultModelType: "openai",
                                ui: new NonCloneableHolder()
                            };
                        }
                        return undefined;
                    },
                    update: async () => undefined
                };
            }
            return {
                get: () => undefined,
                update: async () => undefined
            };
        };
        const manager = new settings_1.SettingsManager();
        const settings = manager.getSettings();
        assert.equal(settings.defaultModelType, "openai");
        assert.equal(settings.ui.openOnStartup, true);
        assert.equal(typeof settings.openai.modelName, "string");
    }
    finally {
        workspaceAny.getConfiguration = originalGetConfiguration;
    }
}
async function testSettingsManagerNormalizesInvalidCommonParams() {
    const workspaceAny = vscode.workspace;
    const originalGetConfiguration = workspaceAny.getConfiguration;
    try {
        workspaceAny.getConfiguration = (section) => {
            if (!section) {
                return {
                    get: (key) => {
                        if (key === "multiModelAi") {
                            return {
                                commonParams: {
                                    temperature: 0,
                                    maxTokens: 0,
                                    contextCount: 0,
                                    requestTimeoutMs: 0
                                }
                            };
                        }
                        return undefined;
                    },
                    update: async () => undefined
                };
            }
            return {
                get: () => undefined,
                update: async () => undefined
            };
        };
        const manager = new settings_1.SettingsManager();
        const settings = manager.getSettings();
        assert.equal(settings.commonParams.temperature, 0);
        assert.equal(settings.commonParams.maxTokens, 4096);
        assert.equal(settings.commonParams.contextCount, 15);
        assert.equal(settings.commonParams.requestTimeoutMs, 60000);
    }
    finally {
        workspaceAny.getConfiguration = originalGetConfiguration;
    }
}
async function testOpenAiCompatibleAdapter() {
    const calls = [];
    const originalFetch = globalThis.fetch;
    globalThis.fetch = (async (input, init) => {
        const url = String(input);
        const body = init?.body ? JSON.parse(String(init.body)) : undefined;
        calls.push({ url, payload: body });
        return new Response(JSON.stringify({
            choices: [
                {
                    message: {
                        content: "pong"
                    }
                }
            ]
        }), {
            status: 200,
            headers: {
                "Content-Type": "application/json"
            }
        });
    });
    try {
        const adapter = new openai_compatible_1.OpenAiCompatibleAdapter(createRuntimeConfig());
        const result = await adapter.chatCompletion([
            { role: "system", content: "system prompt" },
            { role: "user", content: "hello" }
        ]);
        assert.equal(result, "pong");
        assert.equal(calls.length, 1);
        assert.equal(calls[0]?.url, "https://example.com/v1/chat/completions");
        assert.equal(calls[0]?.payload?.model, "gpt-test");
        assert.equal(calls[0]?.payload?.messages?.[1]?.content, "hello");
    }
    finally {
        globalThis.fetch = originalFetch;
    }
}
async function testOpenAiResponsesAdapter() {
    const calls = [];
    const originalFetch = globalThis.fetch;
    globalThis.fetch = (async (input, init) => {
        const url = String(input);
        const body = init?.body ? JSON.parse(String(init.body)) : undefined;
        calls.push({ url, payload: body });
        return new Response(JSON.stringify({
            output_text: "pong-responses"
        }), {
            status: 200,
            headers: {
                "Content-Type": "application/json"
            }
        });
    });
    try {
        const adapter = new openai_compatible_1.OpenAiCompatibleAdapter({
            ...createRuntimeConfig(),
            apiStyle: "responses"
        });
        const result = await adapter.chatCompletion([
            { role: "system", content: "system prompt" },
            { role: "user", content: "hello" }
        ]);
        assert.equal(result, "pong-responses");
        assert.equal(calls.length, 1);
        assert.equal(calls[0]?.url, "https://example.com/v1/responses");
        assert.equal(calls[0]?.payload?.model, "gpt-test");
        assert.equal(calls[0]?.payload?.input?.[1]?.content?.[0]?.text, "hello");
    }
    finally {
        globalThis.fetch = originalFetch;
    }
}
async function testChatSessionControllerContextInjection() {
    const recorded = [];
    const fakeModelManager = {
        validateModelConfig: () => undefined,
        streamChat: async (messages, callbacks) => {
            recorded.push(messages);
            callbacks?.onChunk?.("ok");
            return "ok";
        },
        getContextWindowMessages: (messages) => messages,
        getCurrentModelType: () => "openai",
        getCurrentModelLabel: () => "OpenAI / gpt-test",
        getModelOptions: () => []
    };
    const fakeRulesManager = {
        readRules: async () => "规则 A",
        isEnabled: () => true
    };
    const fakeWorkspaceContextManager = {
        getAutoContext: () => ({
            workspaceFolders: ["demo"],
            activeFile: "src/index.ts",
            openFiles: ["src/index.ts", "README.md"],
            recentFiles: ["src/utils.ts"]
        }),
        listProjectFiles: async () => ["src/index.ts"],
        readWorkspaceFile: async () => ({
            relativePath: "src/index.ts",
            language: "typescript",
            content: "const value = 1;",
            truncated: false
        })
    };
    let storedThreads = [];
    let activeThreadId;
    const fakeThreadStore = {
        getThreads: () => storedThreads,
        getActiveThreadId: () => activeThreadId,
        saveThreads: async () => { },
        saveActiveThreadId: async () => { },
        upsertThread: async (input) => {
            const snapshot = {
                ...input,
                createdAt: Date.now(),
                updatedAt: Date.now()
            };
            storedThreads = [snapshot];
            activeThreadId = snapshot.id;
            return snapshot;
        }
    };
    const fakeProjectIndexManager = {
        getStatus: () => ({
            indexed: false,
            fileCount: 0,
            chunkCount: 0,
            stale: false
        }),
        ensureIndex: async () => ({
            indexed: true,
            fileCount: 1,
            chunkCount: 1,
            stale: false
        }),
        search: () => []
    };
    const executionManager = new agent_execution_manager_1.AgentExecutionManager();
    const controller = new chat_session_controller_1.ChatSessionController(fakeModelManager, fakeRulesManager, fakeWorkspaceContextManager, fakeThreadStore, fakeProjectIndexManager, executionManager, new agent_task_runner_1.AgentTaskRunner(fakeModelManager, fakeWorkspaceContextManager, executionManager));
    await controller.addThreadContext({
        type: "workspace-file",
        title: "src/index.ts",
        content: "const value = 1;"
    });
    await controller.sendPrompt("请解释这个项目");
    assert.equal(recorded.length, 1);
    const messages = recorded[0];
    const systemPayload = messages
        .filter((message) => message.role === "system")
        .map((message) => message.content)
        .join("\n");
    assert.match(systemPayload, /规则 A/);
    assert.match(systemPayload, /demo/);
    assert.match(systemPayload, /src\/index\.ts/);
    assert.match(systemPayload, /const value = 1/);
}
async function testProjectScaffold() {
    const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), "zlmodel-ai-test-"));
    const workspaceAny = vscode.workspace;
    const originalWorkspaceFolders = workspaceAny.workspaceFolders;
    const originalFs = workspaceAny.fs;
    const originalAsRelativePath = workspaceAny.asRelativePath;
    const workspaceFolder = {
        uri: vscode.Uri.file(tempDir),
        name: "tmp",
        index: 0
    };
    workspaceAny.workspaceFolders = [workspaceFolder];
    workspaceAny.fs = {
        createDirectory: async (uri) => {
            await fs.mkdir(uri.fsPath, { recursive: true });
        },
        writeFile: async (uri, content) => {
            await fs.mkdir(path.dirname(uri.fsPath), { recursive: true });
            await fs.writeFile(uri.fsPath, content);
        },
        readFile: async (uri) => {
            return fs.readFile(uri.fsPath);
        },
        stat: async (uri) => {
            return fs.stat(uri.fsPath);
        }
    };
    workspaceAny.asRelativePath = (uri) => {
        const fsPath = typeof uri === "string" ? uri : uri.fsPath;
        return path.relative(tempDir, fsPath).replace(/\\/g, "/");
    };
    const settingsManager = {
        getSettings: () => ({
            workspaceRules: {
                filePath: ".rules",
                enabled: true,
                includeInCompletions: true
            }
        })
    };
    try {
        const rulesManager = new workspace_rules_manager_1.WorkspaceRulesManager(settingsManager);
        const result = await (0, project_scaffold_1.createProjectScaffold)({
            name: "Demo App",
            description: "A demo service",
            template: "custom",
            constraints: "必须包含 README"
        }, rulesManager);
        assert.ok(result.createdFiles.length > 0);
        assert.equal(result.rulesFile, ".rules");
        const rulesText = await fs.readFile(path.join(tempDir, ".rules"), "utf8");
        assert.match(rulesText, /Demo App/);
    }
    finally {
        workspaceAny.workspaceFolders = originalWorkspaceFolders;
        workspaceAny.fs = originalFs;
        workspaceAny.asRelativePath = originalAsRelativePath;
        await fs.rm(tempDir, { recursive: true, force: true });
    }
}
async function testProjectPlan() {
    const fakeModelManager = {
        chat: async (messages) => {
            const merged = messages.map((item) => item.content).join("\n");
            assert.match(merged, /新增用户权限模块/);
            assert.match(merged, /src\/main\.ts/);
            assert.match(merged, /必须使用 TypeScript/);
            return "计划输出";
        }
    };
    const result = await (0, project_plan_1.generateProjectPlan)(fakeModelManager, {
        goal: "新增用户权限模块",
        workspaceSummary: "工作区：demo",
        projectFiles: ["src/main.ts", "src/auth.ts"],
        projectRules: "必须使用 TypeScript",
        threadContext: "当前关注 auth 模块"
    });
    assert.equal(result, "计划输出");
}
async function testThreadStoreOrdering() {
    const state = new Map();
    const store = new thread_store_1.ThreadStore({
        workspaceState: {
            get: (key, fallback) => state.has(key) ? state.get(key) : fallback,
            update: async (key, value) => {
                state.set(key, value);
            }
        }
    });
    await store.upsertThread({
        id: "thread-a",
        title: "A",
        messages: [],
        threadContextItems: [],
        agentMode: "chat"
    });
    await store.upsertThread({
        id: "thread-b",
        title: "B",
        messages: [],
        threadContextItems: [],
        agentMode: "builder"
    });
    const threads = store.getThreads();
    assert.equal(threads[0]?.id, "thread-b");
    assert.equal(store.getActiveThreadId(), "thread-b");
}
async function testProjectIndexSearch() {
    const manager = new project_index_manager_1.ProjectIndexManager({
        listProjectFiles: async () => ["src/auth.ts", "README.md"],
        readWorkspaceFile: async (file) => {
            if (file === "src/auth.ts") {
                return {
                    relativePath: "src/auth.ts",
                    language: "typescript",
                    content: "export function checkPermission(userRole: string) { return userRole === 'admin'; }",
                    truncated: false
                };
            }
            return {
                relativePath: "README.md",
                language: "markdown",
                content: "This project includes auth and role management.",
                truncated: false
            };
        }
    });
    await manager.rebuildIndex();
    const results = manager.search("permission admin");
    assert.ok(results.length > 0);
    assert.equal(results[0]?.path, "src/auth.ts");
    assert.ok((results[0]?.score || 0) > 0);
    assert.ok(Boolean(results[0]?.content));
}
async function testAutoProjectRetrievalPlan() {
    const debugPlan = (0, auto_project_context_1.createAutoProjectRetrievalPlan)("这个报错怎么修", true);
    const implementPlan = (0, auto_project_context_1.createAutoProjectRetrievalPlan)("帮我实现一个新模块", true);
    assert.equal(debugPlan.promptType, "debug");
    assert.ok(debugPlan.searchLimit <= debugPlan.totalLimit);
    assert.equal(implementPlan.promptType, "implement");
    assert.ok(implementPlan.totalLimit > debugPlan.totalLimit);
}
async function testAnalyzeEngineeringTask() {
    const brief = (0, auto_project_context_1.analyzeEngineeringTask)("请实现 src/auth/service.ts 的登录接口，并验证测试是否通过");
    assert.equal(brief.intent, "test");
    assert.equal(brief.shouldVerify, true);
    assert.ok(brief.relatedPaths.includes("src/auth/service.ts"));
    assert.ok(brief.requestedOutput.length > 0);
}
async function testMergeAutoProjectResults() {
    const plan = (0, auto_project_context_1.createAutoProjectRetrievalPlan)("解释当前 auth 逻辑", true);
    const results = (0, auto_project_context_1.mergeAutoProjectResults)({
        prompt: "解释当前 auth 逻辑",
        autoContext: {
            workspaceFolders: ["demo"],
            activeFile: "src/auth/index.ts",
            openFiles: ["src/auth/index.ts", "src/auth/service.ts"],
            recentFiles: ["src/shared/request.ts"]
        },
        projectFiles: [
            "src/auth/index.ts",
            "src/auth/service.ts",
            "src/auth/types.ts",
            "src/shared/request.ts",
            "README.md"
        ],
        searchResults: [
            {
                path: "src/auth/types.ts",
                score: 45,
                excerpt: "auth types",
                source: "project-search"
            }
        ],
        plan
    });
    assert.equal(results[0]?.path, "src/auth/index.ts");
    assert.equal(results[0]?.source, "active-file");
    assert.ok(results.some((item) => item.path === "src/auth/service.ts" && item.source === "adjacent-file"));
    assert.ok(results.some((item) => item.path === "src/shared/request.ts" && item.source === "recent-file"));
    assert.ok(results.some((item) => item.path === "src/auth/types.ts"));
}
async function testMergeAutoProjectResultsPrefersExplicitPath() {
    const plan = (0, auto_project_context_1.createAutoProjectRetrievalPlan)("请修改 src/auth/service.ts 并补充测试", false);
    const results = (0, auto_project_context_1.mergeAutoProjectResults)({
        prompt: "请修改 src/auth/service.ts 并补充测试",
        autoContext: {
            workspaceFolders: ["demo"],
            activeFile: "src/index.ts",
            openFiles: ["src/index.ts"],
            recentFiles: ["src/shared/request.ts"]
        },
        projectFiles: [
            "src/index.ts",
            "src/auth/service.ts",
            "src/auth/service.test.ts",
            "src/shared/request.ts"
        ],
        searchResults: [
            {
                path: "src/auth/service.test.ts",
                score: 20,
                excerpt: "test file",
                source: "project-search"
            }
        ],
        plan
    });
    assert.equal(results[0]?.path, "src/auth/service.ts");
    assert.match(results[0]?.reason || "", /显式提到/);
}
async function testAgentTaskRunnerAppliesWorkspaceFiles() {
    const writes = [];
    const responses = [
        JSON.stringify({
            summary: "新增欢迎模块",
            requiresChanges: true,
            steps: ["创建欢迎模块", "导出欢迎函数"],
            fileChanges: [
                {
                    path: "src/welcome.ts",
                    action: "create",
                    summary: "创建欢迎函数",
                    language: "typescript"
                }
            ],
            verification: ["运行类型检查"]
        }),
        JSON.stringify({
            summary: "已生成文件内容",
            files: [
                {
                    path: "src/welcome.ts",
                    action: "create",
                    summary: "创建欢迎函数",
                    mode: "full",
                    content: "export function welcome(name: string) {\n  return `hello ${name}`;\n}\n"
                }
            ]
        })
    ];
    const fakeModelManager = {
        chat: async () => {
            const next = responses.shift();
            if (!next) {
                throw new Error("unexpected model call");
            }
            return next;
        }
    };
    const fakeWorkspaceContextManager = {
        readWorkspaceFiles: async () => [],
        writeWorkspaceFile: async (filePath, content) => {
            writes.push({ path: filePath, content });
            return filePath;
        }
    };
    const executionManager = new agent_execution_manager_1.AgentExecutionManager();
    const runner = new agent_task_runner_1.AgentTaskRunner(fakeModelManager, fakeWorkspaceContextManager, executionManager);
    const initialState = executionManager.createInitialState("开始执行");
    const states = [];
    const result = await runner.run({
        prompt: "新增 welcome 工具函数",
        agentMode: "builder",
        conversationHistory: [
            { role: "user", content: "新增 welcome 工具函数" }
        ],
        relatedFiles: [],
        taskBrief: (0, auto_project_context_1.analyzeEngineeringTask)("新增 welcome 工具函数"),
        initialState
    }, {
        onStateChange: async (state) => {
            states.push(state.phase);
        }
    });
    assert.equal(writes.length, 0);
    assert.match(result.assistantMessage, /尚未写入文件/);
    assert.ok(states.includes("planning"));
    assert.equal(result.executionState.phase, "awaiting_approval");
    const applyResult = await runner.applyPendingRun(result.executionState, {
        onStateChange: async (state) => {
            states.push(state.phase);
        }
    });
    assert.equal(writes.length, 1);
    assert.equal(writes[0]?.path, "src/welcome.ts");
    assert.match(writes[0]?.content || "", /welcome/);
    assert.match(applyResult.assistantMessage, /Agent 自动执行已完成/);
    assert.ok(states.includes("executing"));
    assert.equal(applyResult.executionState.phase, "completed");
}
async function testAgentTaskRunnerBuildsPatchPreview() {
    const responses = [
        JSON.stringify({
            summary: "更新 greet 文案",
            requiresChanges: true,
            steps: ["修改 greet 函数"],
            fileChanges: [
                {
                    path: "src/app.ts",
                    action: "update",
                    summary: "调整返回文案",
                    language: "typescript"
                }
            ],
            verification: ["运行单测"]
        }),
        JSON.stringify({
            summary: "已生成 patch",
            files: [
                {
                    path: "src/app.ts",
                    action: "update",
                    summary: "调整返回文案",
                    mode: "patch",
                    patch: "<<<<<< SEARCH\nreturn 'hello';\n======\nreturn 'hello world';\n>>>>>> REPLACE"
                }
            ]
        })
    ];
    const fakeModelManager = {
        chat: async () => {
            const next = responses.shift();
            if (!next) {
                throw new Error("unexpected model call");
            }
            return next;
        }
    };
    const fakeWorkspaceContextManager = {
        readWorkspaceFiles: async () => [
            {
                relativePath: "src/app.ts",
                language: "typescript",
                content: "export function greet() {\n  return 'hello';\n}\n",
                truncated: false
            }
        ],
        writeWorkspaceFile: async () => {
            return;
        }
    };
    const executionManager = new agent_execution_manager_1.AgentExecutionManager();
    const runner = new agent_task_runner_1.AgentTaskRunner(fakeModelManager, fakeWorkspaceContextManager, executionManager);
    const result = await runner.run({
        prompt: "把 hello 改成 hello world",
        agentMode: "builder-mcp",
        conversationHistory: [
            { role: "user", content: "把 hello 改成 hello world" }
        ],
        relatedFiles: [],
        taskBrief: (0, auto_project_context_1.analyzeEngineeringTask)("把 hello 改成 hello world"),
        initialState: executionManager.createInitialState("开始执行")
    }, {
        onStateChange: async () => undefined
    });
    assert.equal(result.executionState.phase, "awaiting_approval");
    assert.equal(result.executionState.fileChanges[0]?.mode, "patch");
    assert.match(result.executionState.fileChanges[0]?.patch || "", /SEARCH/);
    assert.match(result.executionState.fileChanges[0]?.proposedContent || "", /hello world/);
}
async function testAgentTaskRunnerRunsVerificationAfterApply() {
    const writes = [];
    const responses = [
        JSON.stringify({
            summary: "新增 util 模块",
            requiresChanges: true,
            steps: ["创建 util 文件"],
            assumptions: ["项目允许新增工具模块"],
            risks: ["需要验证构建是否通过"],
            fileChanges: [
                {
                    path: "src/util.ts",
                    action: "create",
                    summary: "新增 util 方法",
                    language: "typescript"
                }
            ],
            verification: ["运行类型检查"]
        }),
        JSON.stringify({
            summary: "已生成文件内容",
            files: [
                {
                    path: "src/util.ts",
                    action: "create",
                    summary: "新增 util 方法",
                    mode: "full",
                    content: "export const util = () => 'ok';\n"
                }
            ]
        })
    ];
    const fakeModelManager = {
        chat: async () => {
            const next = responses.shift();
            if (!next) {
                throw new Error("unexpected model call");
            }
            return next;
        }
    };
    const fakeWorkspaceContextManager = {
        readWorkspaceFiles: async () => [],
        writeWorkspaceFile: async (filePath, content) => {
            writes.push({ path: filePath, content });
            return filePath;
        }
    };
    const fakeVerificationRunner = {
        run: async () => ({
            status: "passed",
            summary: "已执行自动验证，关键命令通过。",
            commands: [
                {
                    label: "运行类型检查",
                    command: "npm run typecheck",
                    status: "passed",
                    exitCode: 0,
                    output: "ok"
                }
            ]
        })
    };
    const executionManager = new agent_execution_manager_1.AgentExecutionManager();
    const runner = new agent_task_runner_1.AgentTaskRunner(fakeModelManager, fakeWorkspaceContextManager, executionManager, fakeVerificationRunner);
    const result = await runner.run({
        prompt: "新增 util 模块",
        agentMode: "builder",
        conversationHistory: [
            { role: "user", content: "新增 util 模块" }
        ],
        relatedFiles: [],
        taskBrief: {
            ...(0, auto_project_context_1.analyzeEngineeringTask)("实现 util 模块"),
            intent: "implement",
            shouldVerify: true
        },
        initialState: executionManager.createInitialState("开始执行")
    }, {
        onStateChange: async () => undefined
    });
    const applyResult = await runner.applyPendingRun(result.executionState, {
        onStateChange: async () => undefined
    });
    assert.equal(writes.length, 1);
    assert.equal(applyResult.executionState.verificationReport?.status, "passed");
    assert.match(applyResult.assistantMessage, /自动验证/);
    assert.match(applyResult.assistantMessage, /npm run typecheck/);
}
function createMockDocument(input) {
    const lines = input.text.split(/\r?\n/);
    const offsets = [];
    let total = 0;
    for (const line of lines) {
        offsets.push(total);
        total += line.length + 1;
    }
    const clampCharacter = (line, character) => {
        const lineText = lines[Math.max(0, Math.min(line, lines.length - 1))] ?? "";
        return Math.max(0, Math.min(character, lineText.length));
    };
    const positionToOffset = (position) => {
        const line = Math.max(0, Math.min(position.line, lines.length - 1));
        const character = clampCharacter(line, position.character);
        return (offsets[line] ?? 0) + character;
    };
    return {
        uri: vscode.Uri.file(input.fsPath ?? path.join(process.cwd(), "src", "demo.ts")),
        languageId: input.languageId ?? "typescript",
        getText(range) {
            if (!range) {
                return input.text;
            }
            return input.text.slice(positionToOffset(range.start), positionToOffset(range.end));
        },
        lineAt(line) {
            const safeLine = Math.max(0, Math.min(line, lines.length - 1));
            const text = lines[safeLine] ?? "";
            return {
                text,
                range: new vscode.Range(new vscode.Position(safeLine, 0), new vscode.Position(safeLine, text.length))
            };
        },
        offsetAt(position) {
            return positionToOffset(position);
        }
    };
}
function createMockEditor(input) {
    const document = createMockDocument({
        text: input.text,
        languageId: input.languageId,
        fsPath: input.fsPath
    });
    const selection = new vscode.Selection(new vscode.Position(input.selection.startLine, input.selection.startCharacter), new vscode.Position(input.selection.endLine, input.selection.endCharacter));
    const operations = [];
    return {
        document,
        selection,
        operations,
        async edit(callback) {
            callback({
                insert: (_position, text) => {
                    operations.push({ type: "insert", text });
                },
                replace: (_range, text) => {
                    operations.push({ type: "replace", text });
                }
            });
            return true;
        }
    };
}
async function testRegisterCommandsFallbacksAndButtons() {
    const mockApi = vscode.__mock;
    assert.ok(mockApi, "mock vscode helper should be available");
    mockApi.reset();
    const registered = [];
    const context = {
        subscriptions: [],
        extensionUri: vscode.Uri.file(process.cwd())
    };
    const chatAppends = [];
    const localMessages = [];
    let revealCount = 0;
    const modelCalls = [];
    const modelManager = {
        validateModelConfig: () => undefined,
        chat: async (messages) => {
            modelCalls.push(messages);
            if (messages.some((message) => String(message.content).includes("Generate comprehensive API documentation"))) {
                return "```md\n# API\n```";
            }
            return "review-result";
        },
        healthCheck: async () => "ok",
        switchModel: async () => undefined,
        getModelOptions: () => [{ type: "openai", label: "OpenAI", modelName: "gpt-test" }],
        getCurrentModelType: () => "openai",
        getCurrentModelLabel: () => "OpenAI / gpt-test"
    };
    const workspaceContextManager = {
        getAutoContext: () => ({
            workspaceFolders: ["demo"],
            activeFile: "src/demo.ts",
            openFiles: ["src/demo.ts"],
            recentFiles: []
        }),
        listProjectFiles: async () => ["src/demo.ts"],
        readWorkspaceFile: async () => ({
            relativePath: "src/demo.ts",
            language: "typescript",
            content: "export const value = 1;\n",
            truncated: false
        })
    };
    const workspaceRulesManager = {
        readRules: async () => "Use TypeScript",
        ensureRulesFile: async () => vscode.Uri.file(path.join(process.cwd(), ".rules")),
        getConfiguredRelativePath: () => ".rules"
    };
    const chatSession = {
        appendExchange: async (prompt, response) => {
            chatAppends.push({ prompt, response });
        },
        appendLocalMessage: async (role, content) => {
            localMessages.push({ role, content });
        },
        getWorkspaceSummaryPrompt: () => "工作区：demo",
        getThreadContextPrompt: () => "当前关注 src/demo.ts",
        addThreadContext: async () => undefined,
        onSettingsChanged: async () => undefined,
        clearChat: async () => undefined,
        newChat: async () => undefined,
        rebuildProjectIndex: async () => undefined,
        searchProjectIndex: () => []
    };
    const configPanel = {
        show: () => undefined
    };
    (0, register_commands_1.registerCommands)(context, {
        chatSession,
        configPanel,
        modelManager,
        workspaceContextManager,
        workspaceRulesManager,
        revealChatPanel: async () => {
            revealCount += 1;
        }
    });
    registered.push(...mockApi.registeredCommands.keys());
    const reviewEditor = createMockEditor({
        text: "export function demo() {\n  return 1;\n}\n",
        selection: {
            startLine: 0,
            startCharacter: 0,
            endLine: 0,
            endCharacter: 0
        },
        fsPath: path.join(process.cwd(), "src", "demo.ts")
    });
    vscode.window.activeTextEditor = reviewEditor;
    await vscode.commands.executeCommand("multiModelAi.reviewCode");
    assert.equal(chatAppends.length, 1);
    assert.match(chatAppends[0]?.prompt || "", /src[\\/]demo\.ts/);
    assert.match(chatAppends[0]?.prompt || "", /export function demo/);
    mockApi.infoResultQueue.push(undefined);
    await vscode.commands.executeCommand("multiModelAi.generateApiDocs");
    assert.equal(chatAppends.length, 2);
    assert.match(chatAppends[1]?.prompt || "", /Generate comprehensive API documentation/);
    assert.equal(reviewEditor.operations.length, 0);
    mockApi.inputBoxQueue.push("生成一个 greet 函数");
    vscode.window.activeTextEditor = undefined;
    await vscode.commands.executeCommand("multiModelAi.generateCode");
    assert.equal(localMessages.length, 0);
    assert.equal(chatAppends.length, 3);
    assert.equal(revealCount > 0, true);
    assert.equal(mockApi.informationMessages.length > 0, true);
    assert.match(mockApi.informationMessages[mockApi.informationMessages.length - 1]?.message || "", /聊天面板/);
    const html = await fs.readFile(path.join(process.cwd(), "media", "chat.html"), "utf8");
    const dataCommands = [...html.matchAll(/data-command="([^"]+)"/g)].map((match) => match[1]);
    const uniqueCommands = [...new Set(dataCommands)];
    for (const command of uniqueCommands) {
        assert.ok(registered.includes(command), `Missing registered command for ${command}`);
    }
}
async function main() {
    await testInvocationContextBlock();
    await testParseCodexOpenAiFallback();
    await testSettingsManagerIgnoresNonCloneableConfigShapes();
    await testSettingsManagerNormalizesInvalidCommonParams();
    await testOpenAiCompatibleAdapter();
    await testOpenAiResponsesAdapter();
    await testChatSessionControllerContextInjection();
    await testProjectScaffold();
    await testProjectPlan();
    await testThreadStoreOrdering();
    await testProjectIndexSearch();
    await testAutoProjectRetrievalPlan();
    await testMergeAutoProjectResults();
    await testAgentTaskRunnerAppliesWorkspaceFiles();
    await testAgentTaskRunnerBuildsPatchPreview();
    await testRegisterCommandsFallbacksAndButtons();
    console.log("All tests passed.");
}
main().catch((error) => {
    console.error(error);
    process.exitCode = 1;
});
//# sourceMappingURL=run-tests.js.map