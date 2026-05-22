"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.generateCode = generateCode;
const model_1 = require("../constant/model");
const prompt_builder_1 = require("../utils/prompt-builder");
async function generateCode(modelManager, input, languageHint, context) {
    return modelManager.chat([
        { role: "system", content: model_1.FEATURE_SYSTEM_PROMPT },
        {
            role: "user",
            content: [
                (0, prompt_builder_1.buildInvocationContextBlock)(context),
                (0, prompt_builder_1.buildCodeGenerationPrompt)(input, languageHint, context?.projectRules)
            ]
                .filter(Boolean)
                .join("\n\n")
        }
    ]);
}
//# sourceMappingURL=code-generate.js.map