"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.refactorCode = refactorCode;
const shared_1 = require("./shared");
async function refactorCode(modelManager, payload, context) {
    return (0, shared_1.runFeature)(modelManager, {
        ...payload,
        instruction: "Refactor the selected code for readability, maintainability and performance where appropriate. Return improved code first, then a short summary."
    }, context);
}
//# sourceMappingURL=code-refactor.js.map