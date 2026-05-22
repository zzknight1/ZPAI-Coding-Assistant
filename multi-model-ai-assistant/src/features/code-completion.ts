import { ModelManager } from "../core/model-manager";
import { CompletionContext } from "../types";

export async function getCodeCompletion(
  modelManager: ModelManager,
  context: CompletionContext
): Promise<string> {
  return modelManager.codeComplete(context);
}
