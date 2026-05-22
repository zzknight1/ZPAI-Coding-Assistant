# ZLModel AI

`ZLModel AI` is a TypeScript VSCode extension that recreates the right-sidebar interaction model of `TRAE AI: Coding Assistant` and Codex-like workflow on this server:

- right secondary sidebar chat panel
- `Ctrl+U` chat entry
- streaming responses
- code block insertion into the editor
- inline code completion
- explain, refactor, comment, test and fix actions from editor selection
- unified model switching across SiliconFlow, OpenAI, Claude Sonnet and Gemini
- thread context basket for selected code / current file / project files / rules
- project scaffold generation
- project planning for existing repositories
- OpenAI `chat/completions` and `responses` API style support

## Current server-side Trae analysis

The installed extension analyzed on this machine is:

- path: `~/.vscode-server/extensions/marscode.marscode-extension-1.6.30`
- display name: `TRAE AI: Coding Assistant`
- main visible structure:
  - Activity Bar container: `trae`
  - chat view id: `TraeChatView`
  - keybinding: `Ctrl+U`
  - core commands exposed in `package.json`: chat, explain, doc generation, inline completion controls
- public README-declared capabilities:
  - code completion
  - code explanation
  - unit test generation
  - documentation generation
  - AI fix
  - AI Q&A

This plugin mirrors that interaction style but uses your own configurable model endpoints and local VSCode settings storage.

## Project structure

```text
zlmodel-ai-assistant/
├── media/
│   ├── chat.html
│   ├── config.html
│   └── sidebar-icon.svg
├── src/
│   ├── command/
│   ├── config/
│   ├── constant/
│   ├── core/
│   ├── features/
│   ├── ui/
│   ├── utils/
│   ├── extension.ts
│   └── types.ts
├── package.json
└── tsconfig.json
```

## Usage

1. `npm install`
2. `npm run compile`
3. Press `F5` in VSCode to launch the extension host
4. Open `ZLModel AI: Open Settings`
5. Fill API keys and model names
6. Use `Ctrl+U` to open the right chat panel
7. If using OpenAI, choose `chat-completions` or `responses` in the settings panel depending on the model and API style you want

## Notes

- Settings are persisted under the root VSCode setting key `multiModelAi`
- API keys stay in local VSCode settings
- OpenAI and SiliconFlow use one OpenAI-compatible adapter path
- OpenAI supports both `v1/chat/completions` and `v1/responses`
- Claude uses Anthropic Messages API semantics
- Gemini uses Google Generative Language HTTP API
