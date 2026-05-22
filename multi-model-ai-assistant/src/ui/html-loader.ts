import * as fs from "fs";
import * as path from "path";
import * as vscode from "vscode";

export function getNonce(): string {
  const chars =
    "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";
  let value = "";
  for (let i = 0; i < 32; i += 1) {
    value += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return value;
}

export function loadHtmlTemplate(
  extensionUri: vscode.Uri,
  relativePath: string,
  webview: vscode.Webview
): string {
  const absolutePath = path.join(extensionUri.fsPath, relativePath);
  const nonce = getNonce();
  return fs
    .readFileSync(absolutePath, "utf8")
    .replaceAll("{{nonce}}", nonce)
    .replaceAll("{{cspSource}}", webview.cspSource);
}
