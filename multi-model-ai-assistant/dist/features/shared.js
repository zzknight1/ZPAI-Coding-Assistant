"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.runFeature = runFeature;
const model_1 = require("../constant/model");
const prompt_builder_1 = require("../utils/prompt-builder");
async function runFeature(modelManager, request, context) {
    const prompt = [
        (0, prompt_builder_1.buildInvocationContextBlock)(context),
        (0, prompt_builder_1.buildFeaturePrompt)(request, context?.projectRules)
    ]
        .filter(Boolean)
        .join("\n\n");
    const response = await modelManager.chat([
        { role: "system", content: model_1.FEATURE_SYSTEM_PROMPT },
        { role: "user", content: prompt }
    ]);
    return { prompt, response };
}
//# sourceMappingURL=shared.js.map