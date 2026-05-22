import { ModelManager } from "../core/model-manager";
import { FEATURE_SYSTEM_PROMPT } from "../constant/model";
import { ProjectPlanningRequest } from "../types";
import { buildInvocationContextBlock } from "../utils/prompt-builder";

export async function generateProjectPlan(
  modelManager: ModelManager,
  request: ProjectPlanningRequest
): Promise<string> {
  const filePreview = request.projectFiles.length
    ? request.projectFiles.slice(0, 200).map((file) => `- ${file}`).join("\n")
    : "当前项目文件列表为空";

  const prompt = [
    buildInvocationContextBlock({
      projectRules: request.projectRules,
      workspaceSummary: request.workspaceSummary,
      threadContext: request.threadContext
    }),
    "请基于当前项目上下文输出一份可执行的项目规划方案。",
    "输出应包含：目标理解、现状判断、模块拆分、关键文件建议、实施步骤、风险点、测试建议。",
    "如项目已存在代码，请优先给出增量改造方案，而不是推倒重来。",
    `用户目标：${request.goal}`,
    "项目文件列表：",
    filePreview
  ]
    .filter(Boolean)
    .join("\n\n");

  return modelManager.chat([
    { role: "system", content: FEATURE_SYSTEM_PROMPT },
    { role: "user", content: prompt }
  ]);
}
