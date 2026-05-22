import * as path from "path";
import * as vscode from "vscode";
import { SettingsManager } from "../config/settings";

export class WorkspaceRulesManager {
  public constructor(private readonly settingsManager: SettingsManager) {}

  public getConfiguredRelativePath(): string {
    return this.settingsManager.getSettings().workspaceRules.filePath;
  }

  public isEnabled(): boolean {
    return this.settingsManager.getSettings().workspaceRules.enabled;
  }

  public includeInCompletions(): boolean {
    return this.settingsManager.getSettings().workspaceRules.includeInCompletions;
  }

  public getWorkspaceFolder(): vscode.WorkspaceFolder | undefined {
    return vscode.workspace.workspaceFolders?.[0];
  }

  public getRulesUri(): vscode.Uri | undefined {
    const folder = this.getWorkspaceFolder();
    if (!folder) {
      return undefined;
    }

    const relativePath = this.getConfiguredRelativePath().trim() || ".rules";
    return vscode.Uri.joinPath(folder.uri, ...relativePath.split(/[\\/]+/).filter(Boolean));
  }

  public async readRules(): Promise<string | undefined> {
    if (!this.isEnabled()) {
      return undefined;
    }

    const uri = this.getRulesUri();
    if (!uri) {
      return undefined;
    }

    try {
      const content = await vscode.workspace.fs.readFile(uri);
      const text = Buffer.from(content).toString("utf8").trim();
      return text || undefined;
    } catch {
      return undefined;
    }
  }

  public async ensureRulesFile(initialContent?: string): Promise<vscode.Uri> {
    const uri = this.getRulesUri();
    if (!uri) {
      throw new Error("当前没有打开的工作区，无法创建项目规则文件。");
    }

    await vscode.workspace.fs.createDirectory(this.getParentUri(uri));

    const content = initialContent ?? this.buildDefaultRulesTemplate();

    try {
      await vscode.workspace.fs.stat(uri);
    } catch {
      await vscode.workspace.fs.writeFile(uri, Buffer.from(content, "utf8"));
    }

    return uri;
  }

  public async overwriteRulesFile(content: string): Promise<vscode.Uri> {
    const uri = this.getRulesUri();
    if (!uri) {
      throw new Error("当前没有打开的工作区，无法写入项目规则文件。");
    }

    await vscode.workspace.fs.createDirectory(this.getParentUri(uri));
    await vscode.workspace.fs.writeFile(uri, Buffer.from(content, "utf8"));
    return uri;
  }

  public buildDefaultRulesTemplate(extraConstraints?: string): string {
    return [
      "# ZLModel AI 项目规则",
      "",
      "请始终遵守以下约束：",
      "1. 优先生成完整、可运行、可维护的代码。",
      "2. 保持命名清晰，避免无意义缩写。",
      "3. 只在必要时添加简短注释，避免解释显而易见的代码。",
      "4. 修改现有代码时优先保持项目风格一致。",
      "5. 提供测试时优先覆盖正常路径、边界条件和错误路径。",
      extraConstraints ? "" : "",
      extraConstraints ? "附加约束：" : "",
      extraConstraints ?? ""
    ]
      .filter(Boolean)
      .join("\n");
  }

  private getParentUri(uri: vscode.Uri): vscode.Uri {
    const parentPath = path.posix.dirname(uri.path);
    return uri.with({ path: parentPath });
  }
}
