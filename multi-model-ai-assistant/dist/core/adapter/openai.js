"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.OpenAiAdapter = void 0;
const openai_compatible_1 = require("./openai-compatible");
class OpenAiAdapter extends openai_compatible_1.OpenAiCompatibleAdapter {
    constructor(config) {
        super(config);
    }
}
exports.OpenAiAdapter = OpenAiAdapter;
//# sourceMappingURL=openai.js.map