import { ModelManager } from "../core/model-manager";
import {
  FeatureRequest,
  FeatureResult,
  PromptInvocationContext
} from "../types";
import { runFeature } from "./shared";

export async function analyzePerformance(
  modelManager: ModelManager,
  payload: Omit<FeatureRequest, "instruction">,
  context?: PromptInvocationContext
): Promise<FeatureResult> {
  return runFeature(modelManager, {
    ...payload,
    instruction:
      "Analyze the code for performance issues and optimization opportunities:\n" +
      "1. Time complexity analysis (Big O notation)\n" +
      "2. Space complexity analysis\n" +
      "3. Algorithm efficiency\n" +
      "4. Memory usage patterns\n" +
      "5. I/O operations optimization\n" +
      "6. Caching opportunities\n" +
      "7. Parallelization potential\n" +
      "8. Database query optimization\n" +
      "9. Network request optimization\n" +
      "10. Hotspot identification\n\n" +
      "Provide specific optimization suggestions with before/after code examples and expected performance improvements."
  }, context);
}