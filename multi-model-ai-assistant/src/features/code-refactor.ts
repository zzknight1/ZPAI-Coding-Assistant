import { ModelManager } from "../core/model-manager";
import {
  FeatureRequest,
  FeatureResult,
  PromptInvocationContext
} from "../types";
import { runFeature } from "./shared";

export async function refactorCode(
  modelManager: ModelManager,
  payload: Omit<FeatureRequest, "instruction">,
  context?: PromptInvocationContext
): Promise<FeatureResult> {
  return runFeature(modelManager, {
    ...payload,
    instruction:
      "Refactor the selected code for readability, maintainability and performance where appropriate. Return improved code first, then a short summary."
  }, context);
}
