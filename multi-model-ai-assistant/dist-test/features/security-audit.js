"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.auditSecurity = auditSecurity;
const shared_1 = require("./shared");
async function auditSecurity(modelManager, payload, context) {
    return (0, shared_1.runFeature)(modelManager, {
        ...payload,
        instruction: "Perform a comprehensive security audit of the code:\n" +
            "1. SQL Injection vulnerabilities\n" +
            "2. XSS (Cross-Site Scripting) risks\n" +
            "3. CSRF (Cross-Site Request Forgery) protection\n" +
            "4. Authentication and authorization issues\n" +
            "5. Input validation and sanitization\n" +
            "6. Sensitive data exposure\n" +
            "7. Cryptographic weaknesses\n" +
            "8. Dependency vulnerabilities\n" +
            "9. Insecure direct object references\n" +
            "10. Security misconfigurations\n" +
            "11. Logging and monitoring gaps\n" +
            "12. API security issues\n\n" +
            "Identify vulnerabilities by severity (Critical/High/Medium/Low) and provide remediation steps with code examples."
    }, context);
}
//# sourceMappingURL=security-audit.js.map