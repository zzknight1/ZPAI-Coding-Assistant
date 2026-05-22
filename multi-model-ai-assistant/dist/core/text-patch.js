"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.parseReplacePatch = parseReplacePatch;
exports.applyReplacePatch = applyReplacePatch;
function parseReplacePatch(input) {
    const blocks = [];
    const regex = /<<<<<<\s*SEARCH\s*\n([\s\S]*?)\n======\n([\s\S]*?)\n>>>>>>\s*REPLACE/g;
    let match;
    while ((match = regex.exec(input)) !== null) {
        blocks.push({
            search: match[1] ?? "",
            replace: match[2] ?? ""
        });
    }
    return blocks;
}
function applyReplacePatch(original, patchText) {
    const blocks = parseReplacePatch(patchText);
    if (!blocks.length) {
        throw new Error("未解析到有效的 patch 块。");
    }
    let content = original;
    let appliedCount = 0;
    for (const block of blocks) {
        if (!block.search) {
            throw new Error("patch 中存在空的 SEARCH 块。");
        }
        const hitCount = countOccurrences(content, block.search);
        if (hitCount !== 1) {
            throw new Error(`patch 搜索片段命中次数异常：${hitCount}。要求必须恰好命中 1 次。`);
        }
        content = content.replace(block.search, block.replace);
        appliedCount += 1;
    }
    return {
        content,
        appliedCount
    };
}
function countOccurrences(input, search) {
    let count = 0;
    let cursor = 0;
    while (true) {
        const index = input.indexOf(search, cursor);
        if (index < 0) {
            break;
        }
        count += 1;
        cursor = index + search.length;
    }
    return count;
}
//# sourceMappingURL=text-patch.js.map