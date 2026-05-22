"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.fixCode = fixCode;
const shared_1 = require("./shared");
async function fixCode(modelManager, payload, context) {
    return (0, shared_1.runFeature)(modelManager, {
        ...payload,
        instruction: "Find bugs in the selected code and provide a corrected version. Return fixed code first, then list the root causes briefly."
    }, context);
}
//# sourceMappingURL=code-fix.js.map