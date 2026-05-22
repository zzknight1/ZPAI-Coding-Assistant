import {
  AgentExecutionItemStatus,
  AgentExecutionState,
  AgentFileChange,
  AgentTaskPlan,
  AgentPlanStep,
  ProjectSearchResult
} from "../types";

export class AgentExecutionManager {
  public createInitialState(summary: string): AgentExecutionState {
    return {
      runId: this.createId(),
      phase: "idle",
      summary,
      planSteps: [],
      relatedFiles: [],
      fileChanges: [],
      pendingApproval: false,
      updatedAt: Date.now()
    };
  }

  public updatePhase(
    state: AgentExecutionState,
    phase: AgentExecutionState["phase"],
    summary: string,
    patch?: Partial<AgentExecutionState>
  ): AgentExecutionState {
    return {
      ...state,
      ...patch,
      phase,
      summary,
      updatedAt: Date.now()
    };
  }

  public applyPlan(
    state: AgentExecutionState,
    plan: AgentTaskPlan,
    relatedFiles: ProjectSearchResult[]
  ): AgentExecutionState {
    return {
      ...state,
      phase: plan.requiresChanges ? "ready" : "completed",
      summary: plan.summary,
      relatedFiles,
      planText: this.formatPlan(plan),
      verificationSteps: plan.verification,
      verificationReport: undefined,
      pendingApproval: false,
      planSteps: this.buildPlanSteps(plan.steps),
      fileChanges: plan.fileChanges.map((item) => ({
        ...item,
        status: "pending"
      })),
      updatedAt: Date.now()
    };
  }

  public markStepProgress(
    state: AgentExecutionState,
    index: number,
    summary: string
  ): AgentExecutionState {
    return {
      ...state,
      phase: "executing",
      summary,
      planSteps: state.planSteps.map((step, stepIndex) => ({
        ...step,
        status: this.resolveStepStatus(step.status, stepIndex, index)
      })),
      updatedAt: Date.now()
    };
  }

  public markAwaitingApproval(
    state: AgentExecutionState,
    summary: string,
    fileChanges: AgentFileChange[]
  ): AgentExecutionState {
    return {
      ...state,
      phase: "awaiting_approval",
      summary,
      fileChanges,
      pendingApproval: true,
      updatedAt: Date.now()
    };
  }

  public updateFileChangeStatus(
    state: AgentExecutionState,
    path: string,
    status: AgentExecutionItemStatus,
    error?: string
  ): AgentExecutionState {
    return {
      ...state,
      fileChanges: state.fileChanges.map((item) =>
        item.path === path
          ? {
              ...item,
              status,
              error
            }
          : item
      ),
      updatedAt: Date.now()
    };
  }

  public buildPlanStepsFromText(planText: string): AgentPlanStep[] {
    const lines = planText
      .split("\n")
      .map((line) => line.trim())
      .filter((line) => /^\d+\./.test(line) || /^-\s+/.test(line));

    return lines.slice(0, 8).map((line, index) => ({
      id: `step-${index + 1}`,
      title: line.replace(/^\d+\.\s*|^-\s*/, "").slice(0, 80),
      description: line,
      status: index === 0 ? "in_progress" : "pending"
    }));
  }

  public markCompleted(
    state: AgentExecutionState,
    relatedFiles?: ProjectSearchResult[],
    planText?: string,
    patch?: Partial<AgentExecutionState>
  ): AgentExecutionState {
    return {
      ...state,
      ...patch,
      phase: "completed",
      relatedFiles: relatedFiles ?? state.relatedFiles,
      pendingApproval: false,
      planText: planText ?? state.planText,
      planSteps: state.planSteps.map((step) => ({
        ...step,
        status: step.status === "failed" ? "failed" : "completed"
      })),
      fileChanges: state.fileChanges.map((item) => ({
        ...item,
        status: item.status === "failed" ? "failed" : "completed"
      })),
      updatedAt: Date.now()
    };
  }

  public markError(
    state: AgentExecutionState,
    summary: string,
    error: string,
    patch?: Partial<AgentExecutionState>
  ): AgentExecutionState {
    return {
      ...state,
      ...patch,
      phase: "error",
      summary,
      pendingApproval: false,
      error,
      updatedAt: Date.now()
    };
  }

  private buildPlanSteps(steps: string[]): AgentPlanStep[] {
    if (!steps.length) {
      return [];
    }

    return steps.slice(0, 8).map((line, index) => ({
      id: `step-${index + 1}`,
      title: line.slice(0, 80),
      description: line,
      status: index === 0 ? "in_progress" : "pending"
    }));
  }

  private formatPlan(plan: AgentTaskPlan): string {
    return [
      `计划摘要：${plan.summary}`,
      plan.assumptions?.length
        ? `关键假设：\n${plan.assumptions.map((item) => `- ${item}`).join("\n")}`
        : "",
      plan.risks?.length
        ? `风险提示：\n${plan.risks.map((item) => `- ${item}`).join("\n")}`
        : "",
      plan.steps.length
        ? `执行步骤：\n${plan.steps.map((step, index) => `${index + 1}. ${step}`).join("\n")}`
        : "",
      plan.fileChanges.length
        ? `目标文件：\n${plan.fileChanges.map((item) => `- [${item.action}] ${item.path}：${item.summary}`).join("\n")}`
        : "",
      plan.verification.length
        ? `验证建议：\n${plan.verification.map((item) => `- ${item}`).join("\n")}`
        : ""
    ]
      .filter(Boolean)
      .join("\n\n");
  }

  private resolveStepStatus(
    current: AgentExecutionItemStatus,
    stepIndex: number,
    activeIndex: number
  ): AgentExecutionItemStatus {
    if (current === "failed") {
      return current;
    }
    if (stepIndex < activeIndex) {
      return "completed";
    }
    if (stepIndex === activeIndex) {
      return "in_progress";
    }
    return "pending";
  }

  private createId(): string {
    return `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
  }
}
