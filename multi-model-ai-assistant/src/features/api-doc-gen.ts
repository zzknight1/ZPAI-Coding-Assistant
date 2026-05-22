import { ModelManager } from "../core/model-manager";
import {
  FeatureRequest,
  FeatureResult,
  PromptInvocationContext
} from "../types";
import { runFeature } from "./shared";

export async function generateApiDocs(
  modelManager: ModelManager,
  payload: Omit<FeatureRequest, "instruction">,
  context?: PromptInvocationContext
): Promise<FeatureResult> {
  return runFeature(modelManager, {
    ...payload,
    instruction:
      "Generate comprehensive API documentation in Markdown format. Include:\n" +
      "1. Overview and purpose\n" +
      "2. Function/Class signatures\n" +
      "3. Parameters with types and descriptions\n" +
      "4. Return values and types\n" +
      "5. Error handling and exceptions\n" +
      "6. Usage examples\n" +
      "7. Dependencies and requirements\n" +
      "8. Version information\n" +
      "9. Notes and warnings\n" +
      "10. See also references\n\n" +
      "Format the output with proper Markdown headings, code blocks, and tables."
  }, context);
}