import { ModelManager } from "../core/model-manager";
import { FEATURE_SYSTEM_PROMPT } from "../constant/model";
import { PromptInvocationContext } from "../types";
import {
  buildCodeGenerationPrompt,
  buildInvocationContextBlock
} from "../utils/prompt-builder";

export async function generateCode(
  modelManager: ModelManager,
  input: string,
  languageHint?: string,
  context?: PromptInvocationContext
): Promise<string> {
  return modelManager.chat([
    { role: "system", content: FEATURE_SYSTEM_PROMPT },
    {
      role: "user",
      content: [
        buildInvocationContextBlock(context),
        buildCodeGenerationPrompt(input, languageHint, context?.projectRules)
      ]
        .filter(Boolean)
        .join("\n\n")
    }
  ]);
}
