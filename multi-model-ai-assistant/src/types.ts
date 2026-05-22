export type ChatRole = "system" | "user" | "assistant";

export interface ChatMessage {
  role: ChatRole;
  content: string;
}

export type ModelType = "siliconflow" | "openai" | "claude" | "gemini";

export interface CommonParams {
  temperature: number;
  maxTokens: number;
  contextCount: number;
  requestTimeoutMs: number;
}

export interface ProviderSettings {
  apiKey: string;
  baseUrl?: string;
  modelName: string;
  apiStyle?: "chat-completions" | "responses";
}

export interface UiPreferencesSettings {
  openOnStartup: boolean;
}

export interface WorkspaceRulesSettings {
  enabled: boolean;
  filePath: string;
  includeInCompletions: boolean;
}

export interface MultiModelAiSettings {
  defaultModelType: ModelType;
  ui: UiPreferencesSettings;
  workspaceRules: WorkspaceRulesSettings;
  commonParams: CommonParams;
  siliconflow: ProviderSettings;
  openai: ProviderSettings;
  claude: ProviderSettings;
  gemini: ProviderSettings;
}

export interface ModelOption {
  type: ModelType;
  label: string;
  modelName: string;
}

export interface StreamCallbacks {
  onStart?: () => void;
  onChunk?: (chunk: string) => void;
  onComplete?: (fullText: string) => void;
}

export interface ProviderRuntimeConfig extends ProviderSettings {
  type: ModelType;
  commonParams: CommonParams;
}

export interface FeatureRequest {
  instruction: string;
  code: string;
  language: string;
  filePath?: string;
}

export interface FeatureResult {
  prompt: string;
  response: string;
}

export interface ChatSessionMessage {
  id: string;
  role: ChatRole;
  content: string;
  timestamp: number;
}

export type AgentMode = "chat" | "builder" | "builder-mcp";

export interface AgentOption {
  type: AgentMode;
  label: string;
  description: string;
}

export type ThreadContextType =
  | "selection"
  | "file"
  | "workspace-summary"
  | "workspace-file"
  | "project-rules";

export interface ThreadContextItem {
  id: string;
  type: ThreadContextType;
  title: string;
  description?: string;
  content: string;
  timestamp: number;
}

export interface ProjectSearchResult {
  path: string;
  score: number;
  excerpt: string;
  language?: string;
  content?: string;
  startLine?: number;
  endLine?: number;
  source?: "active-file" | "adjacent-file" | "open-file" | "recent-file" | "project-search";
  reason?: string;
}

export interface ProjectIndexStatus {
  indexed: boolean;
  fileCount: number;
  chunkCount?: number;
  lastBuiltAt?: number;
  stale: boolean;
}

export type ConversationTaskIntent =
  | "explain"
  | "debug"
  | "review"
  | "refactor"
  | "implement"
  | "test"
  | "plan"
  | "general";

export type ConversationResponseStyle =
  | "direct_answer"
  | "engineering_walkthrough"
  | "code_generation"
  | "diagnostic"
  | "review_findings"
  | "plan";

export interface EngineeringTaskBrief {
  intent: ConversationTaskIntent;
  responseStyle: ConversationResponseStyle;
  summary: string;
  goal: string;
  constraints: string[];
  requestedOutput: string[];
  validationFocus: string[];
  shouldGenerateCode: boolean;
  shouldPlan: boolean;
  shouldVerify: boolean;
  preferredFileCount: number;
  relatedPaths: string[];
}

export type VerificationStatus =
  | "pending"
  | "running"
  | "passed"
  | "failed"
  | "skipped";

export interface VerificationCommandResult {
  label: string;
  command: string;
  status: VerificationStatus;
  exitCode?: number;
  output?: string;
}

export interface VerificationReport {
  status: VerificationStatus;
  summary: string;
  commands: VerificationCommandResult[];
}

export type AgentExecutionPhase =
  | "idle"
  | "retrieving"
  | "planning"
  | "ready"
  | "awaiting_approval"
  | "executing"
  | "responding"
  | "completed"
  | "error";

export type AgentExecutionItemStatus =
  | "pending"
  | "in_progress"
  | "completed"
  | "failed";

export interface AgentPlanStep {
  id: string;
  title: string;
  description: string;
  status: AgentExecutionItemStatus;
}

export type AgentFileAction = "create" | "update" | "delete";

export interface AgentFileChangePlan {
  path: string;
  action: AgentFileAction;
  summary: string;
  language?: string;
}

export interface AgentFileChange extends AgentFileChangePlan {
  status: AgentExecutionItemStatus;
  mode?: "full" | "patch";
  originalContent?: string;
  proposedContent?: string;
  patch?: string;
  error?: string;
}

export interface AgentTaskPlan {
  summary: string;
  requiresChanges: boolean;
  steps: string[];
  fileChanges: AgentFileChangePlan[];
  verification: string[];
  assumptions?: string[];
  risks?: string[];
  response?: string;
}

export interface AgentExecutionState {
  runId: string;
  phase: AgentExecutionPhase;
  summary: string;
  planSteps: AgentPlanStep[];
  relatedFiles: ProjectSearchResult[];
  fileChanges: AgentFileChange[];
  planText?: string;
  verificationSteps?: string[];
  verificationReport?: VerificationReport;
  taskBrief?: EngineeringTaskBrief;
  finalReport?: string;
  pendingApproval?: boolean;
  updatedAt: number;
  error?: string;
}

export interface ChatThreadSnapshot {
  id: string;
  title: string;
  messages: ChatSessionMessage[];
  threadContextItems: ThreadContextItem[];
  agentMode: AgentMode;
  executionState?: AgentExecutionState;
  createdAt: number;
  updatedAt: number;
}

export interface CompletionContext {
  prefix: string;
  suffix: string;
  language: string;
  filePath?: string;
  projectRules?: string;
  workspaceSummary?: string;
  threadContext?: string;
}

export interface WorkspaceContextFile {
  relativePath: string;
  language: string;
  content: string;
  truncated: boolean;
}

export interface WorkspaceAutoContext {
  workspaceFolders: string[];
  activeFile?: string;
  openFiles: string[];
  recentFiles: string[];
}

export type ProjectTemplateType =
  | "react-vite-ts"
  | "node-api-ts"
  | "python-service"
  | "ts-library"
  | "custom";

export interface ProjectScaffoldRequest {
  name: string;
  template: ProjectTemplateType;
  description: string;
  constraints?: string;
}

export interface GeneratedProjectFile {
  path: string;
  content: string;
}

export interface ProjectScaffoldResult {
  createdFiles: string[];
  overwrittenFiles: string[];
  skippedFiles: string[];
  entryFile?: string;
  rulesFile?: string;
}

export interface PromptInvocationContext {
  projectRules?: string;
  workspaceSummary?: string;
  threadContext?: string;
}

export interface ProjectPlanningRequest {
  goal: string;
  workspaceSummary: string;
  projectFiles: string[];
  projectRules?: string;
  threadContext?: string;
}
