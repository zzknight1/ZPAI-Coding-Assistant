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
exports.WorkspaceContextManager = void 0;
const path = __importStar(require("path"));
const vscode = __importStar(require("vscode"));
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
class WorkspaceContextManager {
    recentFiles = new Map();
    constructor() {
        this.captureEditorState();
        vscode.window.onDidChangeActiveTextEditor?.((editor) => {
            this.trackUri(editor?.document.uri);
        });
        vscode.workspace.onDidOpenTextDocument?.((document) => {
            this.trackUri(document.uri);
        });
    }
    getWorkspaceFolder() {
        const activeUri = vscode.window.activeTextEditor?.document.uri;
        if (activeUri) {
            const activeFolder = vscode.workspace.getWorkspaceFolder(activeUri);
            if (activeFolder) {
                return activeFolder;
            }
        }
        return vscode.workspace.workspaceFolders?.[0];
    }
    async listProjectFiles(limit = 200) {
        const folder = this.getWorkspaceFolder();
        if (!folder) {
            return [];
        }
        const files = await vscode.workspace.findFiles(new vscode.RelativePattern(folder, "**/*"), DEFAULT_EXCLUDES, limit);
        return files
            .map((uri) => vscode.workspace.asRelativePath(uri, false))
            .sort((a, b) => a.localeCompare(b));
    }
    async listWorkspaceFilesWithContent(limit = 200, maxCharsPerFile = 12000) {
        const files = await this.listProjectFiles(limit);
        const results = [];
        for (const file of files) {
            try {
                results.push(await this.readWorkspaceFile(file, maxCharsPerFile));
            }
            catch {
                continue;
            }
        }
        return results;
    }
    getAutoContext() {
        const folders = (vscode.workspace.workspaceFolders ?? []).map((folder) => folder.name);
        const activeUri = vscode.window.activeTextEditor?.document.uri;
        const activeFile = activeUri && activeUri.scheme === "file"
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
            .filter((uri) => uri instanceof vscode.Uri && uri.scheme === "file")
            .map((uri) => vscode.workspace.asRelativePath(uri, false));
        const recentFiles = this.getRecentFiles(activeFile, openFiles);
        return {
            workspaceFolders: folders,
            activeFile,
            openFiles: [...new Set(openFiles)],
            recentFiles
        };
    }
    async readWorkspaceFile(relativeOrAbsolutePath, maxChars = 16000) {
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
    async readWorkspaceFiles(paths, maxChars = 16000) {
        const results = [];
        for (const item of paths) {
            try {
                results.push(await this.readWorkspaceFile(item, maxChars));
            }
            catch {
                continue;
            }
        }
        return results;
    }
    async writeWorkspaceFile(relativeOrAbsolutePath, content) {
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
    async fileExists(relativeOrAbsolutePath) {
        const targetUri = this.resolveWorkspaceUri(relativeOrAbsolutePath);
        if (!targetUri) {
            return false;
        }
        try {
            await vscode.workspace.fs.stat(targetUri);
            return true;
        }
        catch {
            return false;
        }
    }
    async deleteWorkspaceFile(relativeOrAbsolutePath) {
        const targetUri = this.resolveWorkspaceUri(relativeOrAbsolutePath);
        if (!targetUri) {
            throw new Error(`无法删除项目文件：${relativeOrAbsolutePath}`);
        }
        const fsAny = vscode.workspace.fs;
        if (!fsAny.delete) {
            throw new Error("当前 VS Code 环境不支持删除文件接口。");
        }
        await fsAny.delete(targetUri, { recursive: false, useTrash: false });
    }
    resolveWorkspaceUri(relativeOrAbsolutePath) {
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
    captureEditorState() {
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
    trackUri(uri) {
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
    getRecentFiles(activeFile, openFiles = []) {
        const excluded = new Set([
            ...(activeFile ? [activeFile] : []),
            ...openFiles
        ]);
        return [...this.recentFiles.entries()]
            .sort((left, right) => right[1] - left[1])
            .map(([file]) => file)
            .filter((file) => !excluded.has(file));
    }
}
exports.WorkspaceContextManager = WorkspaceContextManager;
//# sourceMappingURL=workspace-context-manager.js.map