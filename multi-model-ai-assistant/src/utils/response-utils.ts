export interface ParsedResponse {
  fullText: string;
  primaryCode?: string;
  primaryLanguage?: string;
}

export function parseResponseContent(input: string): ParsedResponse {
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

export function parseJsonResponse<T>(input: string): T | undefined {
  const candidates = new Set<string>();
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
      return JSON.parse(candidate) as T;
    } catch {
      continue;
    }
  }

  return undefined;
}
