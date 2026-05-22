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
exports.WorkspaceVerificationRunner = void 0;
const cp = __importStar(require("node:child_process"));
const fs = __importStar(require("node:fs"));
const vscode = __importStar(require("vscode"));
class WorkspaceVerificationRunner {
    workspaceContextManager;
    constructor(workspaceContextManager) {
        this.workspaceContextManager = workspaceContextManager;
    }
    async run(taskBrief) {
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
        const commands = [];
        for (const candidate of candidates) {
            commands.push(await this.runSingleCommand(candidate, folder.uri.fsPath));
        }
        const hasFailed = commands.some((item) => item.status === "failed");
        const hasPassed = commands.some((item) => item.status === "passed");
        const status = hasFailed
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
    async readPackageJson(workspaceUri) {
        const packageUri = vscode.Uri.joinPath(workspaceUri, "package.json");
        try {
            const buffer = await vscode.workspace.fs.readFile(packageUri);
            return JSON.parse(Buffer.from(buffer).toString("utf8"));
        }
        catch {
            return undefined;
        }
    }
    buildCandidateCommands(packageJson, taskBrief) {
        const scripts = packageJson?.scripts ?? {};
        const candidates = [];
        const namesByPriority = taskBrief.intent === "test"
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
    resolvePackageManagerCommand(scriptName) {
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
    fileExistsSync(targetPath) {
        try {
            return fs.existsSync(targetPath);
        }
        catch {
            return false;
        }
    }
    async runSingleCommand(candidate, cwd) {
        return new Promise((resolve) => {
            const child = cp.spawn(candidate.command, {
                cwd,
                shell: true,
                windowsHide: true,
                env: process.env
            });
            let output = "";
            const append = (chunk) => {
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
exports.WorkspaceVerificationRunner = WorkspaceVerificationRunner;
//# sourceMappingURL=workspace-verification-runner.js.map