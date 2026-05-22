import * as vscode from "vscode";
import { CompletionContext } from "../types";

export function getActiveEditorOrThrow(): vscode.TextEditor {
  const editor = vscode.window.activeTextEditor;
  if (!editor) {
    throw new Error("当前没有可用的编辑器。");
  }
  return editor;
}

export function getSelectedCode(editor = getActiveEditorOrThrow()): {
  code: string;
  language: string;
  filePath?: string;
  range: vscode.Range;
} {
  const selection = editor.selection;
  const range = selection.isEmpty
    ? editor.document.lineAt(selection.active.line).range
    : new vscode.Range(selection.start, selection.end);

  const code = editor.document.getText(range);
  return {
    code,
    language: editor.document.languageId,
    filePath: editor.document.uri.fsPath,
    range
  };
}

export function buildCompletionContext(
  document: vscode.TextDocument,
  position: vscode.Position
): CompletionContext {
  const fullText = document.getText();
  const offset = document.offsetAt(position);
  const start = Math.max(0, offset - 4000);
  const end = Math.min(fullText.length, offset + 2000);

  return {
    prefix: fullText.slice(start, offset),
    suffix: fullText.slice(offset, end),
    language: document.languageId,
    filePath: document.uri.fsPath
  };
}

export function getActiveFileContext(maxChars = 12000): {
  content: string;
  language: string;
  filePath?: string;
  truncated: boolean;
} {
  const editor = getActiveEditorOrThrow();
  const fullText = editor.document.getText();
  const truncated = fullText.length > maxChars;

  return {
    content: truncated ? fullText.slice(0, maxChars) : fullText,
    language: editor.document.languageId,
    filePath: editor.document.uri.fsPath,
    truncated
  };
}

export async function insertCodeAtCursor(code: string): Promise<void> {
  const editor = getActiveEditorOrThrow();
  await editor.edit((builder) => {
    builder.insert(editor.selection.active, code);
  });
}

export async function replaceSelection(text: string): Promise<void> {
  const editor = getActiveEditorOrThrow();
  const selection = editor.selection;
  await editor.edit((builder) => {
    if (selection.isEmpty) {
      builder.insert(selection.active, text);
      return;
    }
    builder.replace(selection, text);
  });
}
