"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.StreamAccumulator = void 0;
exports.extractSseEvents = extractSseEvents;
class StreamAccumulator {
    chunks = [];
    append(chunk) {
        this.chunks.push(chunk);
        return this.getContent();
    }
    getContent() {
        return this.chunks.join("");
    }
    clear() {
        this.chunks = [];
    }
}
exports.StreamAccumulator = StreamAccumulator;
function extractSseEvents(buffer) {
    const segments = buffer.split("\n\n");
    const rest = segments.pop() ?? "";
    const events = [];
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
//# sourceMappingURL=stream-parse.js.map