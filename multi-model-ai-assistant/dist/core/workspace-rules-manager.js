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
exports.WorkspaceRulesManager = void 0;
const path = __importStar(require("path"));
const vscode = __importStar(require("vscode"));
class WorkspaceRulesManager {
    settingsManager;
    constructor(settingsManager) {
        this.settingsManager = settingsManager;
    }
    getConfiguredRelativePath() {
        return this.settingsManager.getSettings().workspaceRules.filePath;
    }
    isEnabled() {
        return this.settingsManager.getSettings().workspaceRules.enabled;
    }
    includeInCompletions() {
        return this.settingsManager.getSettings().workspaceRules.includeInCompletions;
    }
    getWorkspaceFolder() {
        return vscode.workspace.workspaceFolders?.[0];
    }
    getRulesUri() {
        const folder = this.getWorkspaceFolder();
        if (!folder) {
            return undefined;
        }
        const relativePath = this.getConfiguredRelativePath().trim() || ".rules";
        return vscode.Uri.joinPath(folder.uri, ...relativePath.split(/[\\/]+/).filter(Boolean));
    }
    async readRules() {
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
        }
        catch {
            return undefined;
        }
    }
    async ensureRulesFile(initialContent) {
        const uri = this.getRulesUri();
        if (!uri) {
            throw new Error("当前没有打开的工作区，无法创建项目规则文件。");
        }
        await vscode.workspace.fs.createDirectory(this.getParentUri(uri));
        const content = initialContent ?? this.buildDefaultRulesTemplate();
        try {
            await vscode.workspace.fs.stat(uri);
        }
        catch {
            await vscode.workspace.fs.writeFile(uri, Buffer.from(content, "utf8"));
        }
        return uri;
    }
    async overwriteRulesFile(content) {
        const uri = this.getRulesUri();
        if (!uri) {
            throw new Error("当前没有打开的工作区，无法写入项目规则文件。");
        }
        await vscode.workspace.fs.createDirectory(this.getParentUri(uri));
        await vscode.workspace.fs.writeFile(uri, Buffer.from(content, "utf8"));
        return uri;
    }
    buildDefaultRulesTemplate(extraConstraints) {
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
    getParentUri(uri) {
        const parentPath = path.posix.dirname(uri.path);
        return uri.with({ path: parentPath });
    }
}
exports.WorkspaceRulesManager = WorkspaceRulesManager;
//# sourceMappingURL=workspace-rules-manager.js.map