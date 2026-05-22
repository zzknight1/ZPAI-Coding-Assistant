"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.generateApiDocs = generateApiDocs;
const shared_1 = require("./shared");
async function generateApiDocs(modelManager, payload, context) {
    return (0, shared_1.runFeature)(modelManager, {
        ...payload,
        instruction: "Generate comprehensive API documentation in Markdown format. Include:\n" +
            "1. Overview and purpose\n" +
            "2. Function/Class signatures\n" +
            "3. Parameters with types and descriptions\n" +
            "4. Return values and types\n" +
            "5. Error handling and exceptions\n" +
            "6. Usage examples\n" +
            "7. Dependencies and requirements\n" +
            "8. Version information\n" +
            "9. Notes and warnings\n" +
            "10. See also references\n\n" +
            "Format the output with proper Markdown headings, code blocks, and tables."
    }, context);
}
//# sourceMappingURL=api-doc-gen.js.map