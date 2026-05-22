import { ModelManager } from "../core/model-manager";
import {
  FeatureRequest,
  FeatureResult,
  PromptInvocationContext
} from "../types";
import { runFeature } from "./shared";

export async function reviewCode(
  modelManager: ModelManager,
  payload: Omit<FeatureRequest, "instruction">,
  context?: PromptInvocationContext
): Promise<FeatureResult> {
  return runFeature(modelManager, {
    ...payload,
    instruction:
      "Perform a comprehensive code review. Analyze:\n" +
      "1. Code quality and maintainability\n" +
      "2. Performance considerations\n" +
      "3. Security vulnerabilities\n" +
      "4. Best practices adherence\n" +
      "5. Error handling\n" +
      "6. Naming conventions\n" +
      "7. Code duplication\n" +
      "8. Testing coverage suggestions\n" +
      "9. Documentation completeness\n" +
      "10. Potential bugs or edge cases\n\n" +
      "Provide specific, actionable recommendations with code examples where appropriate."
  }, context);
}