"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.explainCode = explainCode;
const shared_1 = require("./shared");
async function explainCode(modelManager, payload, context) {
    return (0, shared_1.runFeature)(modelManager, {
        ...payload,
        instruction: "Explain the selected code clearly. Describe purpose, key logic, inputs, outputs, risks and improvement suggestions."
    }, context);
}
//# sourceMappingURL=code-explain.js.map