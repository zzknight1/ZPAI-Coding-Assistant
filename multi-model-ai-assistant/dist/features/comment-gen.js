"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.generateComments = generateComments;
const shared_1 = require("./shared");
async function generateComments(modelManager, payload, context) {
    return (0, shared_1.runFeature)(modelManager, {
        ...payload,
        instruction: "Add helpful code comments or docstrings to the selected code. Keep comments concise and meaningful. Return the commented code first."
    }, context);
}
//# sourceMappingURL=comment-gen.js.map