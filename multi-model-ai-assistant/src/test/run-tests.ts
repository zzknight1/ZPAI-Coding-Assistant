import * as assert from "node:assert";
import * as fs from "node:fs/promises";
import * as os from "node:os";
import * as path from "node:path";
import * as vscode from "vscode";
import { OpenAiCompatibleAdapter } from "../core/adapter/openai-compatible";
import { AgentExecutionManager } from "../core/agent-execution-manager";
import { AgentTaskRunner } from "../core/agent-task-runner";
import { ProjectIndexManager } from "../core/project-index-manager";
import { ThreadStore } from "../core/thread-store";
import { ChatSessionController } from "../ui/chat-session-controller";
import {
  analyzeEngineeringTask,
  createAutoProjectRetrievalPlan,
  mergeAutoProjectResults
} from "../utils/auto-project-context";
import { buildInvocationContextBlock } from "../utils/prompt-builder";
import { createProjectScaffold } from "../features/project-scaffold";
import { generateProjectPlan } from "../features/project-plan";
import { WorkspaceRulesManager } from "../core/workspace-rules-manager";
import { parseCodexOpenAiFallback, SettingsManager } from "../config/settings";
import { registerCommands } from "../command/register-commands";
import { WorkspaceVerificationRunner } from "../core/workspace-verification-runner";
import { VerificationReport } from "../types";

function createRuntimeConfig() {
  return {
    type: "openai" as const,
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

async function testInvocationContextBlock(): Promise<void> {
  const output = buildInvocationContextBlock({
    projectRules: "必须使用 TypeScript",
    workspaceSummary: "工作区：demo",
    threadContext: "文件：src/index.ts"
  });

  assert.match(output, /TypeScript/);
  assert.match(output, /工作区：demo/);
  assert.match(output, /src\/index\.ts/);
}

async function testParseCodexOpenAiFallback(): Promise<void> {
  const result = parseCodexOpenAiFallback(
    [
      'model_provider = "custom"',
      'model = "gpt-5.4"',
      "",
      "[model_providers.custom]",
      'wire_api = "responses"',
      "requires_openai_auth = true",
      'base_url = "https://ai.input.im/v1"'
    ].join("\n"),
    JSON.stringify({
      auth_mode: "apikey",
      OPENAI_API_KEY: "sk-test"
    })
  );

  assert.equal(result?.apiKey, "sk-test");
  assert.equal(result?.baseUrl, "https://ai.input.im/v1");
  assert.equal(result?.modelName, "gpt-5.4");
  assert.equal(result?.apiStyle, "responses");
}

async function testSettingsManagerIgnoresNonCloneableConfigShapes(): Promise<void> {
  const workspaceAny = vscode.workspace as any;
  const originalGetConfiguration = workspaceAny.getConfiguration;

  class NonCloneableHolder {
    public value = "openai";
    public fn = () => "nope";
  }

  try {
    workspaceAny.getConfiguration = (section?: string) => {
      if (!section) {
        return {
          get: (key?: string) => {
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

    const manager = new SettingsManager();
    const settings = manager.getSettings();

    assert.equal(settings.defaultModelType, "openai");
    assert.equal(settings.ui.openOnStartup, true);
    assert.equal(typeof settings.openai.modelName, "string");
  } finally {
    workspaceAny.getConfiguration = originalGetConfiguration;
  }
}

async function testSettingsManagerNormalizesInvalidCommonParams(): Promise<void> {
  const workspaceAny = vscode.workspace as any;
  const originalGetConfiguration = workspaceAny.getConfiguration;

  try {
    workspaceAny.getConfiguration = (section?: string) => {
      if (!section) {
        return {
          get: (key?: string) => {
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

    const manager = new SettingsManager();
    const settings = manager.getSettings();

    assert.equal(settings.commonParams.temperature, 0);
    assert.equal(settings.commonParams.maxTokens, 4096);
    assert.equal(settings.commonParams.contextCount, 15);
    assert.equal(settings.commonParams.requestTimeoutMs, 60000);
  } finally {
    workspaceAny.getConfiguration = originalGetConfiguration;
  }
}

async function testOpenAiCompatibleAdapter(): Promise<void> {
  const calls: Array<{ url: string; payload: any }> = [];
  const originalFetch = globalThis.fetch;

  globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input);
    const body = init?.body ? JSON.parse(String(init.body)) : undefined;
    calls.push({ url, payload: body });

    return new Response(
      JSON.stringify({
        choices: [
          {
            message: {
              content: "pong"
            }
          }
        ]
      }),
      {
        status: 200,
        headers: {
          "Content-Type": "application/json"
        }
      }
    );
  }) as typeof fetch;

  try {
    const adapter = new OpenAiCompatibleAdapter(createRuntimeConfig());
    const result = await adapter.chatCompletion([
      { role: "system", content: "system prompt" },
      { role: "user", content: "hello" }
    ]);

    assert.equal(result, "pong");
    assert.equal(calls.length, 1);
    assert.equal(calls[0]?.url, "https://example.com/v1/chat/completions");
    assert.equal(calls[0]?.payload?.model, "gpt-test");
    assert.equal(calls[0]?.payload?.messages?.[1]?.content, "hello");
  } finally {
    globalThis.fetch = originalFetch;
  }
}

async function testOpenAiResponsesAdapter(): Promise<void> {
  const calls: Array<{ url: string; payload: any }> = [];
  const originalFetch = globalThis.fetch;

  globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input);
    const body = init?.body ? JSON.parse(String(init.body)) : undefined;
    calls.push({ url, payload: body });

    return new Response(
      JSON.stringify({
        output_text: "pong-responses"
      }),
      {
        status: 200,
        headers: {
          "Content-Type": "application/json"
        }
      }
    );
  }) as typeof fetch;

  try {
    const adapter = new OpenAiCompatibleAdapter({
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
  } finally {
    globalThis.fetch = originalFetch;
  }
}

async function testChatSessionControllerContextInjection(): Promise<void> {
  const recorded: any[] = [];
  const fakeModelManager = {
    validateModelConfig: () => undefined,
    streamChat: async (messages: any[], callbacks?: { onChunk?: (chunk: string) => void }) => {
      recorded.push(messages);
      callbacks?.onChunk?.("ok");
      return "ok";
    },
    getContextWindowMessages: (messages: any[]) => messages,
    getCurrentModelType: () => "openai",
    getCurrentModelLabel: () => "OpenAI / gpt-test",
    getModelOptions: () => []
  } as any;

  const fakeRulesManager = {
    readRules: async () => "规则 A",
    isEnabled: () => true
  } as any;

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
  } as any;

  let storedThreads: any[] = [];
  let activeThreadId: string | undefined;

  const fakeThreadStore = {
    getThreads: () => storedThreads,
    getActiveThreadId: () => activeThreadId,
    saveThreads: async () => {},
    saveActiveThreadId: async () => {},
    upsertThread: async (input: any) => {
      const snapshot = {
        ...input,
        createdAt: Date.now(),
        updatedAt: Date.now()
      };
      storedThreads = [snapshot];
      activeThreadId = snapshot.id;
      return snapshot;
    }
  } as unknown as ThreadStore;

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
  } as unknown as ProjectIndexManager;

  const executionManager = new AgentExecutionManager();

  const controller = new ChatSessionController(
    fakeModelManager,
    fakeRulesManager,
    fakeWorkspaceContextManager,
    fakeThreadStore,
    fakeProjectIndexManager,
    executionManager,
    new AgentTaskRunner(
      fakeModelManager,
      fakeWorkspaceContextManager,
      executionManager
    )
  );

  await controller.addThreadContext({
    type: "workspace-file",
    title: "src/index.ts",
    content: "const value = 1;"
  });
  await controller.sendPrompt("请解释这个项目");

  assert.equal(recorded.length, 1);
  const messages = recorded[0];
  const systemPayload = messages
    .filter((message: any) => message.role === "system")
    .map((message: any) => message.content)
    .join("\n");

  assert.match(systemPayload, /规则 A/);
  assert.match(systemPayload, /demo/);
  assert.match(systemPayload, /src\/index\.ts/);
  assert.match(systemPayload, /const value = 1/);
}

async function testProjectScaffold(): Promise<void> {
  const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), "zlmodel-ai-test-"));

  const workspaceAny = vscode.workspace as any;
  const originalWorkspaceFolders = workspaceAny.workspaceFolders;
  const originalFs = workspaceAny.fs;
  const originalAsRelativePath = workspaceAny.asRelativePath;

  const workspaceFolder = {
    uri: vscode.Uri.file(tempDir),
    name: "tmp",
    index: 0
  } as vscode.WorkspaceFolder;

  workspaceAny.workspaceFolders = [workspaceFolder];

  workspaceAny.fs = {
    createDirectory: async (uri: vscode.Uri) => {
      await fs.mkdir(uri.fsPath, { recursive: true });
    },
    writeFile: async (uri: vscode.Uri, content: Uint8Array) => {
      await fs.mkdir(path.dirname(uri.fsPath), { recursive: true });
      await fs.writeFile(uri.fsPath, content);
    },
    readFile: async (uri: vscode.Uri) => {
      return fs.readFile(uri.fsPath);
    },
    stat: async (uri: vscode.Uri) => {
      return fs.stat(uri.fsPath);
    }
  };

  workspaceAny.asRelativePath = (uri: vscode.Uri | string) => {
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
  } as SettingsManager;

  try {
    const rulesManager = new WorkspaceRulesManager(settingsManager);
    const result = await createProjectScaffold(
      {
        name: "Demo App",
        description: "A demo service",
        template: "custom",
        constraints: "必须包含 README"
      },
      rulesManager
    );

    assert.ok(result.createdFiles.length > 0);
    assert.equal(result.rulesFile, ".rules");

    const rulesText = await fs.readFile(path.join(tempDir, ".rules"), "utf8");
    assert.match(rulesText, /Demo App/);
  } finally {
    workspaceAny.workspaceFolders = originalWorkspaceFolders;
    workspaceAny.fs = originalFs;
    workspaceAny.asRelativePath = originalAsRelativePath;
    await fs.rm(tempDir, { recursive: true, force: true });
  }
}

async function testProjectPlan(): Promise<void> {
  const fakeModelManager = {
    chat: async (messages: Array<{ role: string; content: string }>) => {
      const merged = messages.map((item) => item.content).join("\n");
      assert.match(merged, /新增用户权限模块/);
      assert.match(merged, /src\/main\.ts/);
      assert.match(merged, /必须使用 TypeScript/);
      return "计划输出";
    }
  } as any;

  const result = await generateProjectPlan(fakeModelManager, {
    goal: "新增用户权限模块",
    workspaceSummary: "工作区：demo",
    projectFiles: ["src/main.ts", "src/auth.ts"],
    projectRules: "必须使用 TypeScript",
    threadContext: "当前关注 auth 模块"
  });

  assert.equal(result, "计划输出");
}

async function testThreadStoreOrdering(): Promise<void> {
  const state = new Map<string, unknown>();
  const store = new ThreadStore({
    workspaceState: {
      get: (key: string, fallback?: unknown) => state.has(key) ? state.get(key) : fallback,
      update: async (key: string, value: unknown) => {
        state.set(key, value);
      }
    }
  } as any);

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

async function testProjectIndexSearch(): Promise<void> {
  const manager = new ProjectIndexManager({
    listProjectFiles: async () => ["src/auth.ts", "README.md"],
    readWorkspaceFile: async (file: string) => {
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
  } as any);

  await manager.rebuildIndex();
  const results = manager.search("permission admin");
  assert.ok(results.length > 0);
  assert.equal(results[0]?.path, "src/auth.ts");
  assert.ok((results[0]?.score || 0) > 0);
  assert.ok(Boolean(results[0]?.content));
}

async function testAutoProjectRetrievalPlan(): Promise<void> {
  const debugPlan = createAutoProjectRetrievalPlan("这个报错怎么修", true);
  const implementPlan = createAutoProjectRetrievalPlan("帮我实现一个新模块", true);

  assert.equal(debugPlan.promptType, "debug");
  assert.ok(debugPlan.searchLimit <= debugPlan.totalLimit);
  assert.equal(implementPlan.promptType, "implement");
  assert.ok(implementPlan.totalLimit > debugPlan.totalLimit);
}

async function testAnalyzeEngineeringTask(): Promise<void> {
  const brief = analyzeEngineeringTask("请实现 src/auth/service.ts 的登录接口，并验证测试是否通过");

  assert.equal(brief.intent, "test");
  assert.equal(brief.shouldVerify, true);
  assert.ok(brief.relatedPaths.includes("src/auth/service.ts"));
  assert.ok(brief.requestedOutput.length > 0);
}

async function testMergeAutoProjectResults(): Promise<void> {
  const plan = createAutoProjectRetrievalPlan("解释当前 auth 逻辑", true);
  const results = mergeAutoProjectResults({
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

async function testMergeAutoProjectResultsPrefersExplicitPath(): Promise<void> {
  const plan = createAutoProjectRetrievalPlan("请修改 src/auth/service.ts 并补充测试", false);
  const results = mergeAutoProjectResults({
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

async function testAgentTaskRunnerAppliesWorkspaceFiles(): Promise<void> {
  const writes: Array<{ path: string; content: string }> = [];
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
  } as any;

  const fakeWorkspaceContextManager = {
    readWorkspaceFiles: async () => [],
    writeWorkspaceFile: async (filePath: string, content: string) => {
      writes.push({ path: filePath, content });
      return filePath;
    }
  } as any;

  const executionManager = new AgentExecutionManager();
  const runner = new AgentTaskRunner(
    fakeModelManager,
    fakeWorkspaceContextManager,
    executionManager
  );

  const initialState = executionManager.createInitialState("开始执行");
  const states: string[] = [];

  const result = await runner.run(
      {
        prompt: "新增 welcome 工具函数",
        agentMode: "builder",
        conversationHistory: [
          { role: "user", content: "新增 welcome 工具函数" }
        ],
        relatedFiles: [],
        taskBrief: analyzeEngineeringTask("新增 welcome 工具函数"),
        initialState
      },
    {
      onStateChange: async (state) => {
        states.push(state.phase);
      }
    }
  );

  assert.equal(writes.length, 0);
  assert.match(result.assistantMessage, /尚未写入文件/);
  assert.ok(states.includes("planning"));
  assert.equal(result.executionState.phase, "awaiting_approval");

  const applyResult = await runner.applyPendingRun(
    result.executionState,
    {
      onStateChange: async (state) => {
        states.push(state.phase);
      }
    }
  );

  assert.equal(writes.length, 1);
  assert.equal(writes[0]?.path, "src/welcome.ts");
  assert.match(writes[0]?.content || "", /welcome/);
  assert.match(applyResult.assistantMessage, /Agent 自动执行已完成/);
  assert.ok(states.includes("executing"));
  assert.equal(applyResult.executionState.phase, "completed");
}

async function testAgentTaskRunnerBuildsPatchPreview(): Promise<void> {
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
  } as any;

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
  } as any;

  const executionManager = new AgentExecutionManager();
  const runner = new AgentTaskRunner(
    fakeModelManager,
    fakeWorkspaceContextManager,
    executionManager
  );

  const result = await runner.run(
      {
        prompt: "把 hello 改成 hello world",
        agentMode: "builder-mcp",
        conversationHistory: [
          { role: "user", content: "把 hello 改成 hello world" }
        ],
        relatedFiles: [],
        taskBrief: analyzeEngineeringTask("把 hello 改成 hello world"),
        initialState: executionManager.createInitialState("开始执行")
      },
      {
        onStateChange: async () => undefined
      }
  );

  assert.equal(result.executionState.phase, "awaiting_approval");
  assert.equal(result.executionState.fileChanges[0]?.mode, "patch");
  assert.match(result.executionState.fileChanges[0]?.patch || "", /SEARCH/);
  assert.match(result.executionState.fileChanges[0]?.proposedContent || "", /hello world/);
}

async function testAgentTaskRunnerRunsVerificationAfterApply(): Promise<void> {
  const writes: Array<{ path: string; content: string }> = [];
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
  } as any;

  const fakeWorkspaceContextManager = {
    readWorkspaceFiles: async () => [],
    writeWorkspaceFile: async (filePath: string, content: string) => {
      writes.push({ path: filePath, content });
      return filePath;
    }
  } as any;

  const fakeVerificationRunner = {
    run: async (): Promise<VerificationReport> => ({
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

  const executionManager = new AgentExecutionManager();
  const runner = new AgentTaskRunner(
    fakeModelManager,
    fakeWorkspaceContextManager,
    executionManager,
    fakeVerificationRunner
  );

  const result = await runner.run(
    {
      prompt: "新增 util 模块",
      agentMode: "builder",
      conversationHistory: [
        { role: "user", content: "新增 util 模块" }
      ],
      relatedFiles: [],
      taskBrief: {
        ...analyzeEngineeringTask("实现 util 模块"),
        intent: "implement",
        shouldVerify: true
      },
      initialState: executionManager.createInitialState("开始执行")
    },
    {
      onStateChange: async () => undefined
    }
  );

  const applyResult = await runner.applyPendingRun(
    result.executionState,
    {
      onStateChange: async () => undefined
    }
  );

  assert.equal(writes.length, 1);
  assert.equal(applyResult.executionState.verificationReport?.status, "passed");
  assert.match(applyResult.assistantMessage, /自动验证/);
  assert.match(applyResult.assistantMessage, /npm run typecheck/);
}

function createMockDocument(input: {
  text: string;
  languageId?: string;
  fsPath?: string;
}) {
  const lines = input.text.split(/\r?\n/);
  const offsets: number[] = [];
  let total = 0;
  for (const line of lines) {
    offsets.push(total);
    total += line.length + 1;
  }

  const clampCharacter = (line: number, character: number) => {
    const lineText = lines[Math.max(0, Math.min(line, lines.length - 1))] ?? "";
    return Math.max(0, Math.min(character, lineText.length));
  };

  const positionToOffset = (position: vscode.Position) => {
    const line = Math.max(0, Math.min(position.line, lines.length - 1));
    const character = clampCharacter(line, position.character);
    return (offsets[line] ?? 0) + character;
  };

  return {
    uri: vscode.Uri.file(input.fsPath ?? path.join(process.cwd(), "src", "demo.ts")),
    languageId: input.languageId ?? "typescript",
    getText(range?: vscode.Range) {
      if (!range) {
        return input.text;
      }

      return input.text.slice(positionToOffset(range.start), positionToOffset(range.end));
    },
    lineAt(line: number) {
      const safeLine = Math.max(0, Math.min(line, lines.length - 1));
      const text = lines[safeLine] ?? "";
      return {
        text,
        range: new vscode.Range(
          new vscode.Position(safeLine, 0),
          new vscode.Position(safeLine, text.length)
        )
      };
    },
    offsetAt(position: vscode.Position) {
      return positionToOffset(position);
    }
  } as any;
}

function createMockEditor(input: {
  text: string;
  selection: {
    startLine: number;
    startCharacter: number;
    endLine: number;
    endCharacter: number;
  };
  languageId?: string;
  fsPath?: string;
}) {
  const document = createMockDocument({
    text: input.text,
    languageId: input.languageId,
    fsPath: input.fsPath
  });
  const selection = new vscode.Selection(
    new vscode.Position(input.selection.startLine, input.selection.startCharacter),
    new vscode.Position(input.selection.endLine, input.selection.endCharacter)
  );
  const operations: Array<{ type: "insert" | "replace"; text: string }> = [];

  return {
    document,
    selection,
    operations,
    async edit(callback: (builder: { insert(position: vscode.Position, text: string): void; replace(range: vscode.Range, text: string): void }) => void) {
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
  } as any;
}

async function testRegisterCommandsFallbacksAndButtons(): Promise<void> {
  const mockApi = (vscode as any).__mock;
  assert.ok(mockApi, "mock vscode helper should be available");
  mockApi.reset();

  const registered: string[] = [];
  const context = {
    subscriptions: [],
    extensionUri: vscode.Uri.file(process.cwd())
  } as any;

  const chatAppends: Array<{ prompt: string; response: string }> = [];
  const localMessages: Array<{ role: string; content: string }> = [];
  let revealCount = 0;

  const modelCalls: any[] = [];
  const modelManager = {
    validateModelConfig: () => undefined,
    chat: async (messages: any[]) => {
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
  } as any;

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
  } as any;

  const workspaceRulesManager = {
    readRules: async () => "Use TypeScript",
    ensureRulesFile: async () => vscode.Uri.file(path.join(process.cwd(), ".rules")),
    getConfiguredRelativePath: () => ".rules"
  } as any;

  const chatSession = {
    appendExchange: async (prompt: string, response: string) => {
      chatAppends.push({ prompt, response });
    },
    appendLocalMessage: async (role: string, content: string) => {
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
  } as any;

  const configPanel = {
    show: () => undefined
  } as any;

  registerCommands(context, {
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
  (vscode.window as any).activeTextEditor = reviewEditor;

  await (vscode.commands as any).executeCommand("multiModelAi.reviewCode");
  assert.equal(chatAppends.length, 1);
  assert.match(chatAppends[0]?.prompt || "", /src[\\/]demo\.ts/);
  assert.match(chatAppends[0]?.prompt || "", /export function demo/);

  mockApi.infoResultQueue.push(undefined);
  await (vscode.commands as any).executeCommand("multiModelAi.generateApiDocs");
  assert.equal(chatAppends.length, 2);
  assert.match(chatAppends[1]?.prompt || "", /Generate comprehensive API documentation/);
  assert.equal(reviewEditor.operations.length, 0);

  mockApi.inputBoxQueue.push("生成一个 greet 函数");
  (vscode.window as any).activeTextEditor = undefined;
  await (vscode.commands as any).executeCommand("multiModelAi.generateCode");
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

async function main(): Promise<void> {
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
