"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.AgentExecutionManager = void 0;
class AgentExecutionManager {
    createInitialState(summary) {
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
    updatePhase(state, phase, summary, patch) {
        return {
            ...state,
            ...patch,
            phase,
            summary,
            updatedAt: Date.now()
        };
    }
    applyPlan(state, plan, relatedFiles) {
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
    markStepProgress(state, index, summary) {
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
    markAwaitingApproval(state, summary, fileChanges) {
        return {
            ...state,
            phase: "awaiting_approval",
            summary,
            fileChanges,
            pendingApproval: true,
            updatedAt: Date.now()
        };
    }
    updateFileChangeStatus(state, path, status, error) {
        return {
            ...state,
            fileChanges: state.fileChanges.map((item) => item.path === path
                ? {
                    ...item,
                    status,
                    error
                }
                : item),
            updatedAt: Date.now()
        };
    }
    buildPlanStepsFromText(planText) {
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
    markCompleted(state, relatedFiles, planText, patch) {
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
    markError(state, summary, error, patch) {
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
    buildPlanSteps(steps) {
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
    formatPlan(plan) {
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
    resolveStepStatus(current, stepIndex, activeIndex) {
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
    createId() {
        return `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
    }
}
exports.AgentExecutionManager = AgentExecutionManager;
//# sourceMappingURL=agent-execution-manager.js.map