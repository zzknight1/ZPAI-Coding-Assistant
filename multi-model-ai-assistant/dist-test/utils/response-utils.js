"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.parseResponseContent = parseResponseContent;
exports.parseJsonResponse = parseJsonResponse;
function parseResponseContent(input) {
    const match = input.match(/```([\w-]+)?\n([\s\S]*?)```/);
    if (!match) {
        return { fullText: input };
    }
    return {
        fullText: input,
        primaryLanguage: match[1] || undefined,
        primaryCode: match[2]?.trimEnd() || undefined
    };
}
function parseJsonResponse(input) {
    const candidates = new Set();
    const trimmed = input.trim();
    const fencedMatch = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
    if (fencedMatch?.[1]) {
        candidates.add(fencedMatch[1].trim());
    }
    const firstBrace = trimmed.indexOf("{");
    const lastBrace = trimmed.lastIndexOf("}");
    if (firstBrace >= 0 && lastBrace > firstBrace) {
        candidates.add(trimmed.slice(firstBrace, lastBrace + 1));
    }
    candidates.add(trimmed);
    for (const candidate of candidates) {
        try {
            return JSON.parse(candidate);
        }
        catch {
            continue;
        }
    }
    return undefined;
}
//# sourceMappingURL=response-utils.js.map