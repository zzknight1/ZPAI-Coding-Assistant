"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.analyzePerformance = analyzePerformance;
const shared_1 = require("./shared");
async function analyzePerformance(modelManager, payload, context) {
    return (0, shared_1.runFeature)(modelManager, {
        ...payload,
        instruction: "Analyze the code for performance issues and optimization opportunities:\n" +
            "1. Time complexity analysis (Big O notation)\n" +
            "2. Space complexity analysis\n" +
            "3. Algorithm efficiency\n" +
            "4. Memory usage patterns\n" +
            "5. I/O operations optimization\n" +
            "6. Caching opportunities\n" +
            "7. Parallelization potential\n" +
            "8. Database query optimization\n" +
            "9. Network request optimization\n" +
            "10. Hotspot identification\n\n" +
            "Provide specific optimization suggestions with before/after code examples and expected performance improvements."
    }, context);
}
//# sourceMappingURL=perf-analysis.js.map