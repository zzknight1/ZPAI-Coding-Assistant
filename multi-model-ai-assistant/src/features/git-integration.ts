import * as vscode from "vscode";
import * as path from "path";
import { ModelManager } from "../core/model-manager";
import { WorkspaceContextManager } from "../core/workspace-context-manager";
import { PromptInvocationContext, FeatureRequest, FeatureResult } from "../types";
import { runFeature } from "./shared";

interface GitChangeItem {
  uri: vscode.Uri;
  status: unknown;
}

interface GitRepository {
  state: {
    workingTreeChanges: GitChangeItem[];
  };
  diff(uri: vscode.Uri): Promise<string>;
}

interface GitApi {
  getRepository(uri: vscode.Uri): GitRepository | undefined;
}

interface GitExtensionLike {
  getAPI(version: number): GitApi;
}

export interface GitChange {
  filePath: string;
  status: string;
  additions: number;
  deletions: number;
}

export interface GitDiffResult {
  changes: GitChange[];
  totalAdditions: number;
  totalDeletions: number;
  summary: string;
}

export async function getGitChanges(): Promise<GitChange[]> {
  const workspaceFolder = vscode.workspace.workspaceFolders?.[0];
  if (!workspaceFolder) {
    throw new Error("No workspace folder found");
  }

  const gitExtension = vscode.extensions.getExtension<GitExtensionLike>("vscode.git");
  if (!gitExtension) {
    throw new Error("Git extension not available");
  }

  const gitExtensionExports = await gitExtension.activate();
  const git = gitExtensionExports.getAPI(1);
  const repo = git.getRepository(workspaceFolder.uri);
  
  if (!repo) {
    throw new Error("Not a git repository");
  }

  const changes: GitChange[] = [];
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
        } else if (line.startsWith("-") && !line.startsWith("--")) {
          deletions++;
        }
      }
    } catch {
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

export async function generateCommitMessage(
  modelManager: ModelManager,
  context?: PromptInvocationContext
): Promise<string> {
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

export async function reviewPullRequest(
  modelManager: ModelManager,
  workspaceContextManager: WorkspaceContextManager,
  context?: PromptInvocationContext
): Promise<FeatureResult> {
  const changes = await getGitChanges();
  
  if (changes.length === 0) {
    throw new Error("No changes to review");
  }
  
  const changedFiles = changes.map(c => c.filePath);
  const fileContents = await workspaceContextManager.readWorkspaceFiles(changedFiles);
  
  const codeContent = fileContents
    .map(f => `File: ${f.relativePath}\nLanguage: ${f.language}\n\n${f.content}`)
    .join("\n\n---\n\n");
  
  return runFeature(modelManager, {
    instruction:
      "Review this pull request/merge request:\n" +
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

export async function analyzeCodeHistory(
  modelManager: ModelManager,
  workspaceContextManager: WorkspaceContextManager,
  filePath: string,
  context?: PromptInvocationContext
): Promise<FeatureResult> {
  const fileData = await workspaceContextManager.readWorkspaceFile(filePath);
  
  return runFeature(modelManager, {
    instruction:
      "Analyze the code evolution and provide insights:\n" +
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

export async function generateReleaseNotes(
  modelManager: ModelManager,
  context?: PromptInvocationContext
): Promise<string> {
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
