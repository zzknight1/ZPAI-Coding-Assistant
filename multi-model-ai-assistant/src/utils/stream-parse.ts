export class StreamAccumulator {
  private chunks: string[] = [];

  public append(chunk: string): string {
    this.chunks.push(chunk);
    return this.getContent();
  }

  public getContent(): string {
    return this.chunks.join("");
  }

  public clear(): void {
    this.chunks = [];
  }
}

export interface SseEvent {
  event?: string;
  data: string;
}

export function extractSseEvents(buffer: string): {
  events: SseEvent[];
  rest: string;
} {
  const segments = buffer.split("\n\n");
  const rest = segments.pop() ?? "";
  const events: SseEvent[] = [];

  for (const segment of segments) {
    const lines = segment.split("\n");
    const event = lines
      .find((line) => line.startsWith("event:"))
      ?.slice(6)
      .trim();
    const dataLines = lines
      .filter((line) => line.startsWith("data:"))
      .map((line) => line.slice(5).trim());

    if (!dataLines.length) {
      continue;
    }

    events.push({
      event,
      data: dataLines.join("\n")
    });
  }

  return { events, rest };
}
