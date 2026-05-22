import * as path from "path";
import * as vscode from "vscode";
import {
  WorkspaceAutoContext,
  WorkspaceContextFile
} from "../types";

const DEFAULT_EXCLUDES = [
  "**/.git/**",
  "**/node_modules/**",
  "**/dist/**",
  "**/build/**",
  "**/.next/**",
  "**/.turbo/**",
  "**/.cache/**",
  "**/coverage/**",
  "**/*.min.*",
  "**/*.lock"
].join(",");

export class WorkspaceContextManager {
  private readonly recentFiles = new Map<string, number>();

  public constructor() {
    this.captureEditorState();
    vscode.window.onDidChangeActiveTextEditor?.((editor) => {
      this.trackUri(editor?.document.uri);
    });
    vscode.workspace.onDidOpenTextDocument?.((document) => {
      this.trackUri(document.uri);
    });
  }

  public getWorkspaceFolder(): vscode.WorkspaceFolder | undefined {
    const activeUri = vscode.window.activeTextEditor?.document.uri;
    if (activeUri) {
      const activeFolder = vscode.workspace.getWorkspaceFolder(activeUri);
      if (activeFolder) {
        return activeFolder;
      }
    }

    return vscode.workspace.workspaceFolders?.[0];
  }

  public async listProjectFiles(limit = 200): Promise<string[]> {
    const folder = this.getWorkspaceFolder();
    if (!folder) {
      return [];
    }

    const files = await vscode.workspace.findFiles(
      new vscode.RelativePattern(folder, "**/*"),
      DEFAULT_EXCLUDES,
      limit
    );

    return files
      .map((uri) => vscode.workspace.asRelativePath(uri, false))
      .sort((a, b) => a.localeCompare(b));
  }

  public async listWorkspaceFilesWithContent(
    limit = 200,
    maxCharsPerFile = 12000
  ): Promise<WorkspaceContextFile[]> {
    const files = await this.listProjectFiles(limit);
    const results: WorkspaceContextFile[] = [];

    for (const file of files) {
      try {
        results.push(await this.readWorkspaceFile(file, maxCharsPerFile));
      } catch {
        continue;
      }
    }

    return results;
  }

  public getAutoContext(): WorkspaceAutoContext {
    const folders = (vscode.workspace.workspaceFolders ?? []).map((folder) => folder.name);
    const activeUri = vscode.window.activeTextEditor?.document.uri;
    const activeFile =
      activeUri && activeUri.scheme === "file"
        ? vscode.workspace.asRelativePath(activeUri, false)
        : undefined;

    const openFiles = (vscode.window.tabGroups?.all ?? [])
      .flatMap((group) => group.tabs)
      .map((tab) => {
        const input = tab.input;
        if (input instanceof vscode.TabInputText) {
          return input.uri;
        }
        return undefined;
      })
      .filter((uri): uri is vscode.Uri => uri instanceof vscode.Uri && uri.scheme === "file")
      .map((uri) => vscode.workspace.asRelativePath(uri, false));

    const recentFiles = this.getRecentFiles(activeFile, openFiles);

    return {
      workspaceFolders: folders,
      activeFile,
      openFiles: [...new Set(openFiles)],
      recentFiles
    };
  }

  public async readWorkspaceFile(
    relativeOrAbsolutePath: string,
    maxChars = 16000
  ): Promise<WorkspaceContextFile> {
    const targetUri = this.resolveWorkspaceUri(relativeOrAbsolutePath);
    if (!targetUri) {
      throw new Error(`未找到项目文件：${relativeOrAbsolutePath}`);
    }

    const document = await vscode.workspace.openTextDocument(targetUri);
    const fullText = document.getText();
    const truncated = fullText.length > maxChars;

    return {
      relativePath: vscode.workspace.asRelativePath(targetUri, false),
      language: document.languageId,
      content: truncated ? fullText.slice(0, maxChars) : fullText,
      truncated
    };
  }

  public async readWorkspaceFiles(
    paths: string[],
    maxChars = 16000
  ): Promise<WorkspaceContextFile[]> {
    const results: WorkspaceContextFile[] = [];

    for (const item of paths) {
      try {
        results.push(await this.readWorkspaceFile(item, maxChars));
      } catch {
        continue;
      }
    }

    return results;
  }

  public async writeWorkspaceFile(
    relativeOrAbsolutePath: string,
    content: string
  ): Promise<string> {
    const targetUri = this.resolveWorkspaceUri(relativeOrAbsolutePath);
    if (!targetUri) {
      throw new Error(`无法写入项目文件：${relativeOrAbsolutePath}`);
    }

    const parent = targetUri.with({
      path: path.posix.dirname(targetUri.path)
    });
    await vscode.workspace.fs.createDirectory(parent);
    await vscode.workspace.fs.writeFile(targetUri, Buffer.from(content, "utf8"));
    return vscode.workspace.asRelativePath(targetUri, false);
  }

  public async fileExists(relativeOrAbsolutePath: string): Promise<boolean> {
    const targetUri = this.resolveWorkspaceUri(relativeOrAbsolutePath);
    if (!targetUri) {
      return false;
    }

    try {
      await vscode.workspace.fs.stat(targetUri);
      return true;
    } catch {
      return false;
    }
  }

  public async deleteWorkspaceFile(relativeOrAbsolutePath: string): Promise<void> {
    const targetUri = this.resolveWorkspaceUri(relativeOrAbsolutePath);
    if (!targetUri) {
      throw new Error(`无法删除项目文件：${relativeOrAbsolutePath}`);
    }

    const fsAny = vscode.workspace.fs as typeof vscode.workspace.fs & {
      delete?: (uri: vscode.Uri, options?: { recursive?: boolean; useTrash?: boolean }) => Thenable<void>;
    };

    if (!fsAny.delete) {
      throw new Error("当前 VS Code 环境不支持删除文件接口。");
    }

    await fsAny.delete(targetUri, { recursive: false, useTrash: false });
  }

  public resolveWorkspaceUri(relativeOrAbsolutePath: string): vscode.Uri | undefined {
    const normalized = relativeOrAbsolutePath.trim();
    if (!normalized) {
      return undefined;
    }

    const folder = this.getWorkspaceFolder();
    if (!folder) {
      return undefined;
    }

    if (path.isAbsolute(normalized)) {
      return vscode.Uri.file(normalized);
    }

    const segments = normalized.split(/[\\/]+/).filter(Boolean);
    return vscode.Uri.joinPath(folder.uri, ...segments);
  }

  private captureEditorState(): void {
    this.trackUri(vscode.window.activeTextEditor?.document.uri);

    for (const group of vscode.window.tabGroups?.all ?? []) {
      for (const tab of group.tabs) {
        const input = tab.input;
        if (input instanceof vscode.TabInputText) {
          this.trackUri(input.uri);
        }
      }
    }
  }

  private trackUri(uri: vscode.Uri | undefined): void {
    if (!uri || uri.scheme !== "file") {
      return;
    }

    const relativePath = vscode.workspace.asRelativePath(uri, false);
    if (!relativePath || relativePath === uri.fsPath) {
      return;
    }

    this.recentFiles.set(relativePath, Date.now());
    if (this.recentFiles.size > 40) {
      const oldest = [...this.recentFiles.entries()]
        .sort((left, right) => left[1] - right[1])[0]?.[0];
      if (oldest) {
        this.recentFiles.delete(oldest);
      }
    }
  }

  private getRecentFiles(
    activeFile?: string,
    openFiles: string[] = []
  ): string[] {
    const excluded = new Set<string>([
      ...(activeFile ? [activeFile] : []),
      ...openFiles
    ]);

    return [...this.recentFiles.entries()]
      .sort((left, right) => right[1] - left[1])
      .map(([file]) => file)
      .filter((file) => !excluded.has(file));
  }
}
