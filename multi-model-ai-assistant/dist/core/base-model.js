"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.BaseModel = void 0;
class BaseModel {
    config;
    constructor(config) {
        this.config = config;
    }
    setConfig(options) {
        this.config = options;
    }
    getModelName() {
        return this.config.modelName;
    }
    getProviderType() {
        return this.config.type;
    }
}
exports.BaseModel = BaseModel;
//# sourceMappingURL=base-model.js.map