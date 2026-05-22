import { ModelType } from "../types";

export const EXTENSION_ID = "zlmodel-ai-assistant";
export const SETTINGS_KEY = "multiModelAi";
export const SECONDARY_CHAT_CONTAINER_ID = "multiModelAiSecondary";
export const CHAT_SECONDARY_VIEW_ID = "multiModelAi.chatSecondaryView";
export const CONFIG_PANEL_ID = "multiModelAi.settingsPanel";
export const RULES_LANGUAGE_ID = "zlmodel-rules";

export const MODEL_LABELS: Record<ModelType, string> = {
  siliconflow: "SiliconFlow",
  openai: "OpenAI",
  claude: "Claude Sonnet",
  gemini: "Gemini"
};

export const FEATURE_SYSTEM_PROMPT = [
  "你是 VSCode 内置的高级软件工程助手。",
  "回答应具体、正确、简洁，并优先给出代码。",
  "生成代码时，在可行情况下返回完整可运行代码。",
  "如果工作区存在项目规则、代码约束或架构约定，必须严格遵守。",
  "你可以结合当前会话显式添加的文件、选区、项目规则和工作区摘要进行回答。",
  "尽量保持与用户一致的语言。",
  "涉及修改建议时，只有在必要时才先做简短说明，再给出代码。"
].join(" ");

export const AGENT_MODE_SYSTEM_PROMPTS = {
  chat: [
    "当前模式：通用编程对话。",
    "优先直接回答用户问题，并在需要时输出代码、解释、重构建议或测试。"
  ].join(" "),
  builder: [
    "当前模式：项目构建助手。",
    "你需要更主动地给出实现步骤、文件拆分建议、项目结构和可执行代码。"
  ].join(" "),
  "builder-mcp": [
    "当前模式：项目构建助手（增强上下文）。",
    "优先基于当前工作区、线程上下文和项目约束进行端到端实现建议，必要时输出涉及多个文件的改造方案。"
  ].join(" ")
} as const;

export const COMPLETION_SYSTEM_PROMPT = [
  "你是一个行内代码补全引擎。",
  "只返回应插入到当前光标处的代码。",
  "不要包含 Markdown 代码围栏。",
  "如果提供了项目规则，补全必须遵守这些规则。",
  "不要解释答案。"
].join(" ");
