"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.getCodeCompletion = getCodeCompletion;
async function getCodeCompletion(modelManager, context) {
    return modelManager.codeComplete(context);
}
//# sourceMappingURL=code-completion.js.map