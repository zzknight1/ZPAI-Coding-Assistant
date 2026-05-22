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
exports.getActiveEditorOrThrow = getActiveEditorOrThrow;
exports.getSelectedCode = getSelectedCode;
exports.buildCompletionContext = buildCompletionContext;
exports.getActiveFileContext = getActiveFileContext;
exports.insertCodeAtCursor = insertCodeAtCursor;
exports.replaceSelection = replaceSelection;
const vscode = __importStar(require("vscode"));
function getActiveEditorOrThrow() {
    const editor = vscode.window.activeTextEditor;
    if (!editor) {
        throw new Error("当前没有可用的编辑器。");
    }
    return editor;
}
function getSelectedCode(editor = getActiveEditorOrThrow()) {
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
function buildCompletionContext(document, position) {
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
function getActiveFileContext(maxChars = 12000) {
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
async function insertCodeAtCursor(code) {
    const editor = getActiveEditorOrThrow();
    await editor.edit((builder) => {
        builder.insert(editor.selection.active, code);
    });
}
async function replaceSelection(text) {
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
//# sourceMappingURL=editor-utils.js.map