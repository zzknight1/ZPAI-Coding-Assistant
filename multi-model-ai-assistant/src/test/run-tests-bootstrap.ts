import Module = require("node:module");
import * as path from "node:path";

const originalResolveFilename = (Module as any)._resolveFilename;

(Module as any)._resolveFilename = function patchedResolve(
  request: string,
  parent: unknown,
  isMain: boolean,
  options: unknown
) {
  if (request === "vscode") {
    return path.resolve(__dirname, "./support/vscode/index.js");
  }
  return originalResolveFilename.call(this, request, parent, isMain, options);
};

void import("./run-tests");
