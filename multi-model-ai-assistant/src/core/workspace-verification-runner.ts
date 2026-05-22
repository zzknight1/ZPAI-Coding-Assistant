import * as cp from "node:child_process";
import * as fs from "node:fs";
import * as vscode from "vscode";
import {
  EngineeringTaskBrief,
  VerificationCommandResult,
  VerificationReport,
  VerificationStatus
} from "../types";
import { WorkspaceContextManager } from "./workspace-context-manager";

interface PackageJsonLike {
  scripts?: Record<string, string>;
}

interface CandidateCommand {
  label: string;
  command: string;
  priority: number;
}

export class WorkspaceVerificationRunner {
  public constructor(
    private readonly workspaceContextManager: WorkspaceContextManager
  ) {}

  public async run(taskBrief: EngineeringTaskBrief): Promise<VerificationReport> {
    const folder = this.workspaceContextManager.getWorkspaceFolder();
    if (!folder) {
      return {
        status: "skipped",
        summary: "未打开工作区，跳过自动验证。",
        commands: []
      };
    }

    const packageJson = await this.readPackageJson(folder.uri);
    const candidates = this.buildCandidateCommands(packageJson, taskBrief).slice(0, 3);

    if (!candidates.length) {
      return {
        status: "skipped",
        summary: "当前项目未发现可安全执行的验证脚本，已跳过自动验证。",
        commands: []
      };
    }

    const commands: VerificationCommandResult[] = [];
    for (const candidate of candidates) {
      commands.push(await this.runSingleCommand(candidate, folder.uri.fsPath));
    }

    const hasFailed = commands.some((item) => item.status === "failed");
    const hasPassed = commands.some((item) => item.status === "passed");
    const status: VerificationStatus = hasFailed
      ? "failed"
      : hasPassed
        ? "passed"
        : "skipped";

    const summary = hasFailed
      ? "已执行自动验证，但存在失败命令。"
      : hasPassed
        ? "已执行自动验证，关键命令通过。"
        : "自动验证未执行成功。";

    return {
      status,
      summary,
      commands
    };
  }

  private async readPackageJson(workspaceUri: vscode.Uri): Promise<PackageJsonLike | undefined> {
    const packageUri = vscode.Uri.joinPath(workspaceUri, "package.json");

    try {
      const buffer = await vscode.workspace.fs.readFile(packageUri);
      return JSON.parse(Buffer.from(buffer).toString("utf8")) as PackageJsonLike;
    } catch {
      return undefined;
    }
  }

  private buildCandidateCommands(
    packageJson: PackageJsonLike | undefined,
    taskBrief: EngineeringTaskBrief
  ): CandidateCommand[] {
    const scripts = packageJson?.scripts ?? {};
    const candidates: CandidateCommand[] = [];

    const namesByPriority: Array<[string, string, number]> = taskBrief.intent === "test"
      ? [
          ["test", "运行测试", 100],
          ["test:unit", "运行单元测试", 96],
          ["test:ci", "运行 CI 测试", 94],
          ["check", "运行检查", 92],
          ["typecheck", "运行类型检查", 90],
          ["build", "运行构建", 88]
        ]
      : [
          ["typecheck", "运行类型检查", 100],
          ["check", "运行检查", 98],
          ["build", "运行构建", 96],
          ["lint", "运行 Lint", 94],
          ["test", "运行测试", 92],
          ["test:unit", "运行单元测试", 90]
        ];

    for (const [name, label, priority] of namesByPriority) {
      if (!scripts[name]) {
        continue;
      }

      candidates.push({
        label,
        command: this.resolvePackageManagerCommand(name),
        priority
      });
    }

    return candidates
      .sort((left, right) => right.priority - left.priority)
      .filter((item, index, array) => array.findIndex((candidate) => candidate.command === item.command) === index);
  }

  private resolvePackageManagerCommand(scriptName: string): string {
    const yarnLock = this.workspaceContextManager.resolveWorkspaceUri("yarn.lock");
    const pnpmLock = this.workspaceContextManager.resolveWorkspaceUri("pnpm-lock.yaml");
    const bunLock = this.workspaceContextManager.resolveWorkspaceUri("bun.lockb");

    if (bunLock && this.fileExistsSync(bunLock.fsPath)) {
      return `bun run ${scriptName}`;
    }
    if (pnpmLock && this.fileExistsSync(pnpmLock.fsPath)) {
      return `pnpm run ${scriptName}`;
    }
    if (yarnLock && this.fileExistsSync(yarnLock.fsPath)) {
      return `yarn ${scriptName}`;
    }

    return `npm run ${scriptName}`;
  }

  private fileExistsSync(targetPath: string): boolean {
    try {
      return fs.existsSync(targetPath);
    } catch {
      return false;
    }
  }

  private async runSingleCommand(
    candidate: CandidateCommand,
    cwd: string
  ): Promise<VerificationCommandResult> {
    return new Promise<VerificationCommandResult>((resolve) => {
      const child = cp.spawn(candidate.command, {
        cwd,
        shell: true,
        windowsHide: true,
        env: process.env
      });

      let output = "";
      const append = (chunk: Buffer | string) => {
        output += String(chunk);
        if (output.length > 8_000) {
          output = output.slice(-8_000);
        }
      };

      child.stdout?.on("data", append);
      child.stderr?.on("data", append);

      const timer = setTimeout(() => {
        child.kill();
        resolve({
          label: candidate.label,
          command: candidate.command,
          status: "failed",
          output: `${output}\n[verification-timeout] 命令执行超时`
        });
      }, 90_000);

      child.on("error", (error) => {
        clearTimeout(timer);
        resolve({
          label: candidate.label,
          command: candidate.command,
          status: "failed",
          output: error.message
        });
      });

      child.on("close", (exitCode) => {
        clearTimeout(timer);
        resolve({
          label: candidate.label,
          command: candidate.command,
          status: exitCode === 0 ? "passed" : "failed",
          exitCode: typeof exitCode === "number" ? exitCode : undefined,
          output: output.trim() || undefined
        });
      });
    });
  }
}
