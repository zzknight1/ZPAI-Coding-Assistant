"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.reviewCode = reviewCode;
const shared_1 = require("./shared");
async function reviewCode(modelManager, payload, context) {
    return (0, shared_1.runFeature)(modelManager, {
        ...payload,
        instruction: "Perform a comprehensive code review. Analyze:\n" +
            "1. Code quality and maintainability\n" +
            "2. Performance considerations\n" +
            "3. Security vulnerabilities\n" +
            "4. Best practices adherence\n" +
            "5. Error handling\n" +
            "6. Naming conventions\n" +
            "7. Code duplication\n" +
            "8. Testing coverage suggestions\n" +
            "9. Documentation completeness\n" +
            "10. Potential bugs or edge cases\n\n" +
            "Provide specific, actionable recommendations with code examples where appropriate."
    }, context);
}
//# sourceMappingURL=code-review.js.map