import { FeatureRequest, FeatureResult, PromptInvocationContext } from "../types";
import { ModelManager } from "../core/model-manager";
import { FEATURE_SYSTEM_PROMPT } from "../constant/model";
import {
  buildFeaturePrompt,
  buildInvocationContextBlock
} from "../utils/prompt-builder";

export async function runFeature(
  modelManager: ModelManager,
  request: FeatureRequest,
  context?: PromptInvocationContext
): Promise<FeatureResult> {
  const prompt = [
    buildInvocationContextBlock(context),
    buildFeaturePrompt(request, context?.projectRules)
  ]
    .filter(Boolean)
    .join("\n\n");
  const response = await modelManager.chat([
    { role: "system", content: FEATURE_SYSTEM_PROMPT },
    { role: "user", content: prompt }
  ]);

  return { prompt, response };
}
