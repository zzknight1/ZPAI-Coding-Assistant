VSCode 多模型 AI 编程助手插件开发文档
对标 Trae AI Coding Assistant | 支持硅基流动 / OpenAI/Claude/Gemini 一键切换
一、项目概述
1.1 项目名称
MultiModel-AI-Coding-Assistant
1.2 开发技术栈
主体语言：TypeScript
运行环境：VSCode Extension (Node.js)
依赖库：openai、@anthropic-ai/sdk、@google/generative-ai、vscode-api
通信方式：流式 SSE 接口、统一消息格式封装
1.3 核心定位
1:1 复刻 Trae AI 全部编程辅助功能
内置国内 + 海外全品类大模型 API 接入
用户可视化配置 API 密钥、模型参数，一键无缝切换模型
纯本地配置存储，密钥不上传，安全可用
1.4 支持模型列表
表格
模型服务商	支持模型	接口适配方式
硅基流动 SiliconFlow	DeepSeek、Qwen、Llama 等	兼容 OpenAI 接口格式
OpenAI	Codex、GPT-3.5、GPT-4o	官方标准接口
Anthropic	Claude-Sonnet 全系列	官方 SDK 适配封装
Google	Gemini 全系列	谷歌官方 SDK 适配
二、核心功能设计
2.1 界面 UI 功能（对标 Trae AI）
左侧侧边栏专属 AI 聊天面板
全局快捷键唤起 / 关闭面板
聊天窗口流式打字实时输出回复
代码块高亮渲染、一键插入编辑器
聊天上下文会话记忆功能
顶部模型快速切换下拉选择器
可视化全局配置弹窗
2.2 编程核心能力（全对齐 Trae）
实时代码智能补全（光标上下文感知）
自然语言生成完整业务代码
选中代码一键解释、逻辑梳理
代码重构、性能优化、语法精简
批量生成函数注释、文档注释
自动生成单元测试、接口测试代码
错误代码排查、BUG 定位修复
多语言代码互转、格式规范化
2.3 模型配置管理功能
VSCode 全局配置持久化存储所有服务商密钥
自定义 API 代理地址、请求超时时间
自由设置温度值、最大生成长度、上下文轮数
单独为每个服务商配置默认调用模型
接口连通性一键测试
配置重置、密钥隐藏脱敏展示
2.4 右键菜单快捷功能
选中代码：AI 解释代码
选中代码：AI 优化重构
选中代码：生成注释
选中代码：生成单元测试
选中代码：排查代码错误
三、整体项目架构设计
plaintext
multi-model-ai-assistant/
├── .vscode/                 # 调试配置
├── src/
│   ├── extension.ts          # 插件入口主文件
│   ├── constant/             # 全局常量、模型枚举
│   ├── config/
│   │   └── settings.ts       # VSCode配置读写逻辑
│   ├── core/
│   │   ├── base-model.ts     # 模型统一抽象基类
│   │   ├── model-manager.ts  # 全局模型统一管理器
│   │   └── adapter/          # 各服务商适配器
│   │       ├── siliconflow.ts
│   │       ├── openai.ts
│   │       ├── claude.ts
│   │       └── gemini.ts
│   ├── features/             # Trae核心业务功能
│   │   ├── code-completion.ts # 代码补全
│   │   ├── code-explain.ts    # 代码解释
│   │   ├── code-refactor.ts   # 代码重构
│   │   ├── comment-gen.ts     # 注释生成
│   │   └── test-gen.ts        # 测试代码生成
│   ├── ui/
│   │   ├── chat-webview.ts    # 侧边聊天面板
│   │   └── config-panel.ts    # 配置界面
│   ├── utils/
│   │   ├── stream-parse.ts    # 流式数据解析
│   │   ├── editor-utils.ts    # 编辑器文本获取工具
│   │   └── prompt-builder.ts  # 通用提示词模板
│   └── command/               # 全局命令注册
├── package.json              # 插件声明、依赖、快捷键
├── tsconfig.json             # TS编译配置
└── README.md                  # 插件使用说明
四、统一接口规范设计
4.1 基础消息结构体
typescript
运行
interface ChatMessage {
  role: "user" | "assistant" | "system";
  content: string;
}
4.2 模型基类统一方法
所有模型适配器必须实现以下标准方法，实现无缝切换
typescript
运行
abstract class BaseModel {
  // 普通非流式对话
  abstract chatCompletion(messages: ChatMessage[]): Promise<string>;
  // 流式对话（核心，复刻Trae实时输出）
  abstract streamChat(messages: ChatMessage[]): AsyncIterable<string>;
  // 代码补全专属接口
  abstract codeComplete(context: string): Promise<string>;
  // 更新模型配置
  abstract setConfig(options: any): void;
}
4.3 配置字段规范（写入 VSCode settings）
json
"multiModelAi": {
  "defaultModelType": "siliconflow",
  "commonParams": {
    "temperature": 0.7,
    "maxTokens": 4096,
    "contextCount": 15
  },
  "siliconflow": {
    "apiKey": "",
    "baseUrl": "https://api.siliconflow.cn/v1",
    "modelName": "deepseek-ai/DeepSeek-V3"
  },
  "openai": {
    "apiKey": "",
    "baseUrl": "",
    "modelName": "gpt-4o"
  },
  "claude": {
    "apiKey": "",
    "modelName": "claude-3-5-sonnet-20240620"
  },
  "gemini": {
    "apiKey": "",
    "modelName": "gemini-2.5-pro"
  }
}
五、分阶段开发实施步骤
阶段 1：初始化插件基础骨架
使用yo code生成 TS 版 VSCode 插件模板
配置package.json声明插件权限、侧边栏、快捷键、右键菜单
搭建全局配置读写工具类，对接 VSCode 原生配置 API
完成插件激活、销毁生命周期逻辑
阶段 2：搭建统一模型抽象层
编写BaseModel抽象基类，定义统一调用规范
依次开发四大服务商适配器
硅基流动：复用 OpenAI 请求逻辑，替换请求地址
OpenAI：原生官方 SDK 对接
Claude：封装官方 SDK 转为统一流式格式
Gemini：适配谷歌生成式 AI 格式统一封装
开发全局ModelManager管理器，实现动态切换模型实例
阶段 3：开发侧边聊天面板 UI
基于 VSCode Webview 实现左侧固定聊天面板
实现聊天消息列表、输入框、发送、清空会话功能
对接流式接口，实现逐字实时渲染效果
开发代码块识别、一键插入编辑器功能
嵌入模型切换下拉组件
阶段 4：复刻 Trae 全部编程功能
监听编辑器输入事件，实现上下文代码实时补全
编写各类场景固定提示词模板
绑定编辑器右键菜单，关联解释 / 重构 / 注释等功能
实现会话上下文拼接、历史消息管理
增加代码语言自动识别适配逻辑
阶段 5：配置面板与异常处理
开发可视化 API 密钥配置界面
增加接口请求失败、密钥错误、网络异常友好提示
增加请求超时重试、中断请求功能
完成参数校验、空配置拦截判断
阶段 6：整体联调测试与打包
分别测试硅基流动、GPT、Claude、Gemini 全功能可用性
优化流式输出卡顿、代码渲染格式问题
精简代码体积，优化插件启动速度
使用vsce打包生成.vsix离线安装包
编写使用文档、配置教程、模型切换教程
六、快捷键与命令设计
6.1 全局快捷键
Ctrl+U：打开 / 关闭 AI 聊天面板
Ctrl+Shift+I：选中代码调用 AI 优化
Ctrl+Shift+E：选中代码调用 AI 解释
6.2 插件内置命令
multiModelAi.openChatPanel 打开聊天面板
multiModelAi.openSetting 打开模型配置
multiModelAi.switchModel 快速切换大模型
multiModelAi.clearChatHistory 清空会话记录
multiModelAi.testApiConnect 测试 API 连通性
七、优势与拓展方向
完全脱离 Trae 本体，自主可控，无版本限制
国内硅基流动低延迟低成本，海外模型自由切换
所有逻辑本地运行，配置本地存储，隐私安全
可后续拓展：AI 翻译代码、项目整体分析、文档生成
支持自定义私有部署大模型接口接入
八、开发依赖安装清单
bash
运行
# 插件基础依赖
npm install vscode typescript @types/node
# AI模型对接依赖
npm install openai @anthropic-ai/sdk @google/generative-ai
# 流式解析、工具辅助依赖
npm install eventsource
# 打包工具
npm install -g vsce
九、使用流程说明
安装插件后重启 VSCode
打开插件配置，填入对应平台 API Key
选择默认使用模型（国内优先选硅基流动）
打开聊天面板输入编程需求
选中代码使用右键快捷 AI 功能
需切换模型直接顶部下拉选择，即时生效