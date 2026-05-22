"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.batchRefactor = batchRefactor;
exports.batchAddComments = batchAddComments;
exports.batchFixCode = batchFixCode;
exports.batchGenerateTests = batchGenerateTests;
exports.batchGenerateDocs = batchGenerateDocs;
const shared_1 = require("./shared");
async function batchRefactor(modelManager, workspaceContextManager, instruction, filePatterns, context) {
    const results = [];
    for (const pattern of filePatterns) {
        try {
            const files = await workspaceContextManager.listProjectFiles();
            const matchingFiles = files.filter(file => new RegExp(pattern).test(file));
            for (const file of matchingFiles) {
                try {
                    const fileData = await workspaceContextManager.readWorkspaceFile(file);
                    const result = await (0, shared_1.runFeature)(modelManager, {
                        instruction,
                        code: fileData.content,
                        language: fileData.language,
                        filePath: file
                    }, context);
                    results.push({
                        file,
                        success: true,
                        result: result.response
                    });
                }
                catch (error) {
                    results.push({
                        file,
                        success: false,
                        error: error instanceof Error ? error.message : String(error)
                    });
                }
            }
        }
        catch (error) {
            results.push({
                file: pattern,
                success: false,
                error: error instanceof Error ? error.message : String(error)
            });
        }
    }
    return {
        total: results.length,
        success: results.filter(r => r.success).length,
        failed: results.filter(r => !r.success).length,
        results
    };
}
async function batchAddComments(modelManager, workspaceContextManager, filePatterns, context) {
    return batchRefactor(modelManager, workspaceContextManager, "Add comprehensive comments to the code. Include:\n" +
        "1. Function/class purpose\n" +
        "2. Parameter descriptions\n" +
        "3. Return value explanations\n" +
        "4. Complex logic explanations\n" +
        "5. Edge case handling notes", filePatterns, context);
}
async function batchFixCode(modelManager, workspaceContextManager, filePatterns, context) {
    return batchRefactor(modelManager, workspaceContextManager, "Identify and fix bugs, errors, and issues in the code:\n" +
        "1. Syntax errors\n" +
        "2. Logic errors\n" +
        "3. Type errors\n" +
        "4. Null/undefined handling\n" +
        "5. Async/await issues\n" +
        "6. Error handling improvements", filePatterns, context);
}
async function batchGenerateTests(modelManager, workspaceContextManager, filePatterns, context) {
    return batchRefactor(modelManager, workspaceContextManager, "Generate comprehensive unit tests for the code:\n" +
        "1. Happy path tests\n" +
        "2. Edge case tests\n" +
        "3. Error handling tests\n" +
        "4. Boundary condition tests\n" +
        "5. Mock external dependencies\n" +
        "6. Test setup and teardown", filePatterns, context);
}
async function batchGenerateDocs(modelManager, workspaceContextManager, filePatterns, context) {
    return batchRefactor(modelManager, workspaceContextManager, "Generate comprehensive documentation in Markdown format:\n" +
        "1. Module overview\n" +
        "2. API documentation\n" +
        "3. Usage examples\n" +
        "4. Parameter descriptions\n" +
        "5. Return value documentation\n" +
        "6. Error handling documentation", filePatterns, context);
}
//# sourceMappingURL=batch-operations.js.map