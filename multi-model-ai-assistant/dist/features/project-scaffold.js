"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
Object.defineProperty(exports, "__esModule", { value: true });
exports.createProjectScaffold = createProjectScaffold;
const path = __importStar(require("path"));
const vscode = __importStar(require("vscode"));
async function createProjectScaffold(request, workspaceRulesManager) {
    const workspaceFolder = workspaceRulesManager.getWorkspaceFolder();
    if (!workspaceFolder) {
        throw new Error("当前没有打开的工作区，无法创建项目。");
    }
    const files = buildTemplateFiles(request);
    const createdFiles = [];
    const overwrittenFiles = [];
    const skippedFiles = [];
    for (const file of files) {
        const uri = vscode.Uri.joinPath(workspaceFolder.uri, ...file.path.split(/[\\/]+/).filter(Boolean));
        await vscode.workspace.fs.createDirectory(uri.with({ path: path.posix.dirname(uri.path) }));
        try {
            await vscode.workspace.fs.stat(uri);
            skippedFiles.push(file.path);
        }
        catch {
            await vscode.workspace.fs.writeFile(uri, Buffer.from(file.content, "utf8"));
            createdFiles.push(file.path);
        }
    }
    const rulesContent = workspaceRulesManager.buildDefaultRulesTemplate(request.constraints
        ? `项目名称：${request.name}\n项目描述：${request.description}\n技术栈模板：${request.template}\n额外约束：${request.constraints}`
        : `项目名称：${request.name}\n项目描述：${request.description}\n技术栈模板：${request.template}`);
    const rulesUri = await workspaceRulesManager.ensureRulesFile(rulesContent);
    return {
        createdFiles,
        overwrittenFiles,
        skippedFiles,
        entryFile: files[0]?.path,
        rulesFile: vscode.workspace.asRelativePath(rulesUri)
    };
}
function buildTemplateFiles(request) {
    switch (request.template) {
        case "react-vite-ts":
            return buildReactViteTsFiles(request);
        case "node-api-ts":
            return buildNodeApiTsFiles(request);
        case "python-service":
            return buildPythonServiceFiles(request);
        case "ts-library":
            return buildTsLibraryFiles(request);
        case "custom":
        default:
            return buildCustomFiles(request);
    }
}
function buildReadme(request, commands) {
    return [
        `# ${request.name}`,
        "",
        request.description,
        "",
        "## 开发约定",
        "",
        "- 使用 ZLModel AI 的项目规则文件作为默认代码约束。",
        "- 任何 AI 生成代码都应先符合目录结构、命名和测试要求。",
        request.constraints ? `- 额外约束：${request.constraints}` : "",
        "",
        "## 常用命令",
        "",
        ...commands.map((command) => `- \`${command}\``)
    ]
        .filter(Boolean)
        .join("\n");
}
function buildReactViteTsFiles(request) {
    return [
        {
            path: "README.md",
            content: buildReadme(request, ["npm install", "npm run dev", "npm run build"])
        },
        {
            path: "package.json",
            content: JSON.stringify({
                name: request.name.toLowerCase().replace(/\s+/g, "-"),
                version: "0.1.0",
                private: true,
                type: "module",
                scripts: {
                    dev: "vite",
                    build: "tsc -b && vite build",
                    preview: "vite preview"
                },
                dependencies: {
                    react: "^18.3.1",
                    "react-dom": "^18.3.1"
                },
                devDependencies: {
                    "@types/react": "^18.3.3",
                    "@types/react-dom": "^18.3.0",
                    "@vitejs/plugin-react": "^4.3.1",
                    typescript: "^5.6.2",
                    vite: "^5.4.8"
                }
            }, null, 2)
        },
        {
            path: "tsconfig.json",
            content: JSON.stringify({
                compilerOptions: {
                    target: "ES2020",
                    useDefineForClassFields: true,
                    lib: ["DOM", "DOM.Iterable", "ES2020"],
                    allowJs: false,
                    skipLibCheck: true,
                    esModuleInterop: true,
                    allowSyntheticDefaultImports: true,
                    strict: true,
                    forceConsistentCasingInFileNames: true,
                    module: "ESNext",
                    moduleResolution: "Node",
                    resolveJsonModule: true,
                    isolatedModules: true,
                    noEmit: true,
                    jsx: "react-jsx"
                },
                include: ["src"]
            }, null, 2)
        },
        {
            path: "vite.config.ts",
            content: [
                "import { defineConfig } from 'vite';",
                "import react from '@vitejs/plugin-react';",
                "",
                "export default defineConfig({",
                "  plugins: [react()]",
                "});"
            ].join("\n")
        },
        {
            path: "index.html",
            content: [
                "<!doctype html>",
                '<html lang="zh-CN">',
                "  <head>",
                '    <meta charset="UTF-8" />',
                '    <meta name="viewport" content="width=device-width, initial-scale=1.0" />',
                `    <title>${request.name}</title>`,
                "  </head>",
                "  <body>",
                '    <div id="root"></div>',
                '    <script type="module" src="/src/main.tsx"></script>',
                "  </body>",
                "</html>"
            ].join("\n")
        },
        {
            path: "src/main.tsx",
            content: [
                "import React from 'react';",
                "import ReactDOM from 'react-dom/client';",
                "import './styles.css';",
                "import { App } from './App';",
                "",
                "ReactDOM.createRoot(document.getElementById('root')!).render(",
                "  <React.StrictMode>",
                "    <App />",
                "  </React.StrictMode>",
                ");"
            ].join("\n")
        },
        {
            path: "src/App.tsx",
            content: [
                "export function App(): JSX.Element {",
                "  return (",
                "    <main className=\"app-shell\">",
                `      <h1>${escapeTemplateText(request.name)}</h1>`,
                `      <p>${escapeTemplateText(request.description)}</p>`,
                "    </main>",
                "  );",
                "}"
            ].join("\n")
        },
        {
            path: "src/styles.css",
            content: [
                ":root {",
                "  color-scheme: light;",
                "  font-family: 'Segoe UI', sans-serif;",
                "  background: #f4f7fb;",
                "  color: #132238;",
                "}",
                "",
                "body {",
                "  margin: 0;",
                "}",
                "",
                ".app-shell {",
                "  min-height: 100vh;",
                "  display: grid;",
                "  place-items: center;",
                "  gap: 12px;",
                "  padding: 24px;",
                "}"
            ].join("\n")
        }
    ];
}
function buildNodeApiTsFiles(request) {
    return [
        {
            path: "README.md",
            content: buildReadme(request, ["npm install", "npm run dev", "npm run build"])
        },
        {
            path: "package.json",
            content: JSON.stringify({
                name: request.name.toLowerCase().replace(/\s+/g, "-"),
                version: "0.1.0",
                private: true,
                type: "module",
                scripts: {
                    dev: "tsx watch src/index.ts",
                    build: "tsc -p tsconfig.json",
                    start: "node dist/index.js"
                },
                dependencies: {
                    express: "^4.21.0"
                },
                devDependencies: {
                    "@types/express": "^5.0.0",
                    "@types/node": "^22.7.4",
                    tsx: "^4.19.1",
                    typescript: "^5.6.2"
                }
            }, null, 2)
        },
        {
            path: "tsconfig.json",
            content: JSON.stringify({
                compilerOptions: {
                    target: "ES2022",
                    module: "NodeNext",
                    moduleResolution: "NodeNext",
                    outDir: "dist",
                    rootDir: "src",
                    strict: true,
                    esModuleInterop: true,
                    skipLibCheck: true,
                    types: ["node"]
                },
                include: ["src/**/*"]
            }, null, 2)
        },
        {
            path: "src/index.ts",
            content: [
                "import express from 'express';",
                "",
                "const app = express();",
                "const port = Number(process.env.PORT || 3000);",
                "",
                "app.use(express.json());",
                "",
                "app.get('/health', (_req, res) => {",
                "  res.json({ ok: true, service: 'healthy' });",
                "});",
                "",
                "app.listen(port, () => {",
                "  console.log(`server started on http://localhost:${port}`);",
                "});"
            ].join("\n")
        }
    ];
}
function buildPythonServiceFiles(request) {
    return [
        {
            path: "README.md",
            content: buildReadme(request, ["python -m venv .venv", "pip install -r requirements.txt", "uvicorn app.main:app --reload"])
        },
        {
            path: "requirements.txt",
            content: ["fastapi==0.115.0", "uvicorn==0.30.6"].join("\n")
        },
        {
            path: "app/main.py",
            content: [
                "from fastapi import FastAPI",
                "",
                "app = FastAPI(title='" + escapeTemplateText(request.name) + "')",
                "",
                "",
                "@app.get('/health')",
                "def health() -> dict[str, bool]:",
                "    return {'ok': True}"
            ].join("\n")
        }
    ];
}
function buildTsLibraryFiles(request) {
    return [
        {
            path: "README.md",
            content: buildReadme(request, ["npm install", "npm run build"])
        },
        {
            path: "package.json",
            content: JSON.stringify({
                name: request.name.toLowerCase().replace(/\s+/g, "-"),
                version: "0.1.0",
                private: true,
                main: "dist/index.js",
                types: "dist/index.d.ts",
                scripts: {
                    build: "tsc -p tsconfig.json"
                },
                devDependencies: {
                    typescript: "^5.6.2"
                }
            }, null, 2)
        },
        {
            path: "tsconfig.json",
            content: JSON.stringify({
                compilerOptions: {
                    target: "ES2022",
                    module: "commonjs",
                    outDir: "dist",
                    declaration: true,
                    strict: true
                },
                include: ["src/**/*"]
            }, null, 2)
        },
        {
            path: "src/index.ts",
            content: [
                `export const projectName = ${JSON.stringify(request.name)};`,
                "",
                "export function describeProject(): string {",
                `  return ${JSON.stringify(request.description)};`,
                "}"
            ].join("\n")
        }
    ];
}
function buildCustomFiles(request) {
    return [
        {
            path: "README.md",
            content: buildReadme(request, [])
        },
        {
            path: "docs/project-brief.md",
            content: [
                `# ${request.name}`,
                "",
                "## 项目说明",
                "",
                request.description,
                "",
                "## 约束",
                "",
                request.constraints || "待补充"
            ].join("\n")
        }
    ];
}
function escapeTemplateText(input) {
    return input.replace(/[`$\\]/g, "\\$&");
}
//# sourceMappingURL=project-scaffold.js.map