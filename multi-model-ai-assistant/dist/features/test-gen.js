"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.generateUnitTests = generateUnitTests;
const shared_1 = require("./shared");
async function generateUnitTests(modelManager, payload, context) {
    return (0, shared_1.runFeature)(modelManager, {
        ...payload,
        instruction: "Generate unit tests for the selected code. Include normal cases, edge cases and failure paths. Return runnable test code first."
    }, context);
}
//# sourceMappingURL=test-gen.js.map