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
exports.getGitChanges = getGitChanges;
exports.generateCommitMessage = generateCommitMessage;
exports.reviewPullRequest = reviewPullRequest;
exports.analyzeCodeHistory = analyzeCodeHistory;
exports.generateReleaseNotes = generateReleaseNotes;
const vscode = __importStar(require("vscode"));
const shared_1 = require("./shared");
async function getGitChanges() {
    const workspaceFolder = vscode.workspace.workspaceFolders?.[0];
    if (!workspaceFolder) {
        throw new Error("No workspace folder found");
    }
    const gitExtension = vscode.extensions.getExtension("vscode.git");
    if (!gitExtension) {
        throw new Error("Git extension not available");
    }
    const gitExtensionExports = await gitExtension.activate();
    const git = gitExtensionExports.getAPI(1);
    const repo = git.getRepository(workspaceFolder.uri);
    if (!repo) {
        throw new Error("Not a git repository");
    }
    const changes = [];
    const status = repo.state.workingTreeChanges;
    for (const change of status) {
        const uri = change.uri;
        const relativePath = vscode.workspace.asRelativePath(uri);
        let additions = 0;
        let deletions = 0;
        try {
            const diff = await repo.diff(uri);
            const lines = diff.split("\n");
            for (const line of lines) {
                if (line.startsWith("+") && !line.startsWith("++")) {
                    additions++;
                }
                else if (line.startsWith("-") && !line.startsWith("--")) {
                    deletions++;
                }
            }
        }
        catch {
            // Ignore diff errors
        }
        changes.push({
            filePath: relativePath,
            status: String(change.status),
            additions,
            deletions
        });
    }
    return changes;
}
async function generateCommitMessage(modelManager, context) {
    const changes = await getGitChanges();
    if (changes.length === 0) {
        return "No changes to commit";
    }
    const changesSummary = changes
        .map(c => `- ${c.filePath} (${c.status}): +${c.additions} -${c.deletions}`)
        .join("\n");
    const prompt = `Generate a conventional commit message for the following changes:\n\n${changesSummary}\n\n` +
        "Follow the format: type(scope): description\n" +
        "Types: feat, fix, docs, style, refactor, test, chore\n" +
        "Provide a clear, concise description of what was changed and why.";
    const response = await modelManager.chat([
        { role: "system", content: "You are a helpful assistant that generates clear, conventional commit messages." },
        { role: "user", content: prompt }
    ]);
    return response;
}
async function reviewPullRequest(modelManager, workspaceContextManager, context) {
    const changes = await getGitChanges();
    if (changes.length === 0) {
        throw new Error("No changes to review");
    }
    const changedFiles = changes.map(c => c.filePath);
    const fileContents = await workspaceContextManager.readWorkspaceFiles(changedFiles);
    const codeContent = fileContents
        .map(f => `File: ${f.relativePath}\nLanguage: ${f.language}\n\n${f.content}`)
        .join("\n\n---\n\n");
    return (0, shared_1.runFeature)(modelManager, {
        instruction: "Review this pull request/merge request:\n" +
            "1. Code quality and maintainability\n" +
            "2. Adherence to coding standards\n" +
            "3. Performance implications\n" +
            "4. Security considerations\n" +
            "5. Testing coverage\n" +
            "6. Documentation completeness\n" +
            "7. Potential bugs or edge cases\n" +
            "8. Integration with existing code\n\n" +
            "Provide specific feedback with line references where appropriate.",
        code: codeContent,
        language: "mixed",
        filePath: "PR Review"
    }, context);
}
async function analyzeCodeHistory(modelManager, workspaceContextManager, filePath, context) {
    const fileData = await workspaceContextManager.readWorkspaceFile(filePath);
    return (0, shared_1.runFeature)(modelManager, {
        instruction: "Analyze the code evolution and provide insights:\n" +
            "1. Code complexity trends\n" +
            "2. Potential technical debt\n" +
            "3. Refactoring opportunities\n" +
            "4. Areas needing improvement\n" +
            "5. Code smells and anti-patterns\n" +
            "6. Maintainability assessment\n" +
            "7. Suggestions for future development",
        code: fileData.content,
        language: fileData.language,
        filePath
    }, context);
}
async function generateReleaseNotes(modelManager, context) {
    const changes = await getGitChanges();
    if (changes.length === 0) {
        return "No changes for release notes";
    }
    const changesSummary = changes
        .map(c => `- ${c.filePath} (${c.status})`)
        .join("\n");
    const prompt = `Generate release notes for the following changes:\n\n${changesSummary}\n\n` +
        "Format the release notes with:\n" +
        "- New Features\n" +
        "- Bug Fixes\n" +
        "- Breaking Changes\n" +
        "- Other Changes\n\n" +
        "Use clear, user-friendly language.";
    const response = await modelManager.chat([
        { role: "system", content: "You are a helpful assistant that generates clear, user-friendly release notes." },
        { role: "user", content: prompt }
    ]);
    return response;
}
//# sourceMappingURL=git-integration.js.map