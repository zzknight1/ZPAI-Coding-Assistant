const fs = require("node:fs/promises");
const path = require("node:path");
const os = require("node:os");

const { SiliconFlowAdapter } = require("../dist/core/adapter/siliconflow.js");
const { AgentTaskRunner } = require("../dist/core/agent-task-runner.js");
const { AgentExecutionManager } = require("../dist/core/agent-execution-manager.js");

async function main() {
  const apiKey = process.env.SILICONFLOW_API_KEY;
  if (!apiKey) {
    throw new Error("Missing SILICONFLOW_API_KEY");
  }

  const workspaceRoot = await fs.mkdtemp(path.join(os.tmpdir(), "zlmodel-agent-online-"));
  const targetPath = path.join(workspaceRoot, "src", "app.ts");
  const originalContent = [
    "export function greet() {",
    "  return 'hello';",
    "}",
    ""
  ].join("\n");

  await fs.mkdir(path.dirname(targetPath), { recursive: true });
  await fs.writeFile(targetPath, originalContent, "utf8");

  const adapter = new SiliconFlowAdapter({
    type: "siliconflow",
    apiKey,
    baseUrl: "https://api.siliconflow.cn/v1",
    modelName: "Pro/zai-org/GLM-5.1",
    apiStyle: "chat-completions",
    commonParams: {
      temperature: 0.1,
      maxTokens: 4096,
      contextCount: 12,
      requestTimeoutMs: 120000
    }
  });

  const modelManager = {
    chat: async (messages) => adapter.chatCompletion(messages)
  };

  const workspaceContextManager = {
    async readWorkspaceFiles(paths, maxChars = 18000) {
      const files = [];
      for (const relativePath of paths) {
        const filePath = path.join(workspaceRoot, relativePath);
        try {
          const content = await fs.readFile(filePath, "utf8");
          files.push({
            relativePath,
            language: relativePath.endsWith(".ts") ? "typescript" : "plaintext",
            content: content.length > maxChars ? content.slice(0, maxChars) : content,
            truncated: content.length > maxChars
          });
        } catch {
          continue;
        }
      }
      return files;
    },
    async writeWorkspaceFile(relativePath, content) {
      const filePath = path.join(workspaceRoot, relativePath);
      await fs.mkdir(path.dirname(filePath), { recursive: true });
      await fs.writeFile(filePath, content, "utf8");
      return relativePath;
    },
    async deleteWorkspaceFile(relativePath) {
      const filePath = path.join(workspaceRoot, relativePath);
      await fs.rm(filePath, { force: true });
    }
  };

  const executionManager = new AgentExecutionManager();
  const runner = new AgentTaskRunner(
    modelManager,
    workspaceContextManager,
    executionManager
  );

  const prompt = "把 src/app.ts 中 greet 函数返回值从 hello 改成 hello world，保持 TypeScript 导出函数格式不变，不新增文件。";
  const relatedFileContent = await fs.readFile(targetPath, "utf8");

  const previewResult = await runner.run(
    {
      prompt,
      agentMode: "builder-mcp",
      conversationHistory: [
        {
          role: "user",
          content: prompt
        }
      ],
      projectRules: "必须优先使用 patch 精确修改；如果无法 patch，再返回完整文件内容。",
      workspaceSummary: "工作区：online-verify；当前目标文件：src/app.ts",
      relatedFiles: [
        {
          path: "src/app.ts",
          score: 100,
          excerpt: "return 'hello';",
          language: "typescript",
          content: relatedFileContent,
          startLine: 1,
          endLine: 3
        }
      ],
      initialState: executionManager.createInitialState("开始在线验证")
    },
    {
      onStateChange: async () => undefined
    }
  );

  const previewState = previewResult.executionState;
  if (previewState.phase !== "awaiting_approval") {
    throw new Error(`Unexpected preview phase: ${previewState.phase}`);
  }

  const applyResult = await runner.applyPendingRun(previewState, {
    onStateChange: async () => undefined
  });

  const finalContent = await fs.readFile(targetPath, "utf8");

  const summary = {
    workspaceRoot,
    model: "Pro/zai-org/GLM-5.1",
    provider: "SiliconFlow",
    previewPhase: previewState.phase,
    previewPendingApproval: previewState.pendingApproval,
    previewFileChanges: previewState.fileChanges.map((item) => ({
      path: item.path,
      mode: item.mode,
      status: item.status,
      hasPatch: Boolean(item.patch),
      hasProposedContent: Boolean(item.proposedContent)
    })),
    applyPhase: applyResult.executionState.phase,
    appliedChanges: applyResult.appliedChanges.map((item) => ({
      path: item.path,
      mode: item.mode,
      status: item.status
    })),
    finalContent,
    assistantPreview: previewResult.assistantMessage,
    assistantApply: applyResult.assistantMessage
  };

  console.log(JSON.stringify(summary, null, 2));
}

main().catch((error) => {
  console.error(error instanceof Error ? error.stack || error.message : String(error));
  process.exitCode = 1;
});
