import { ModelManager } from "../core/model-manager";
import {
  FeatureRequest,
  FeatureResult,
  PromptInvocationContext
} from "../types";
import { runFeature } from "./shared";

export async function auditSecurity(
  modelManager: ModelManager,
  payload: Omit<FeatureRequest, "instruction">,
  context?: PromptInvocationContext
): Promise<FeatureResult> {
  return runFeature(modelManager, {
    ...payload,
    instruction:
      "Perform a comprehensive security audit of the code:\n" +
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