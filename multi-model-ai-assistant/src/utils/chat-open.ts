import * as vscode from "vscode";
import {
  CHAT_SECONDARY_VIEW_ID,
  SECONDARY_CHAT_CONTAINER_ID
} from "../constant/model";

export async function openPreferredChatView(): Promise<void> {
  await vscode.commands.executeCommand(
    `workbench.view.extension.${SECONDARY_CHAT_CONTAINER_ID}`
  );
  await vscode.commands.executeCommand(`${CHAT_SECONDARY_VIEW_ID}.focus`);
}
