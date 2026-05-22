"use strict";

const path = require("node:path");
const fs = require("node:fs/promises");

class Uri {
  constructor(fsPath) {
    this.fsPath = path.resolve(fsPath);
    this.path = this.fsPath.split(path.sep).join(path.posix.sep);
    this.scheme = "file";
  }

  static file(fsPath) {
    return new Uri(fsPath);
  }

  static joinPath(base, ...segments) {
    return new Uri(path.join(base.fsPath, ...segments));
  }

  with(change) {
    return new Uri(change.path || this.fsPath);
  }
}

class Position {
  constructor(line, character) {
    this.line = line;
    this.character = character;
  }
}

class Range {
  constructor(start, end) {
    if (start instanceof Position && end instanceof Position) {
      this.start = start;
      this.end = end;
      return;
    }

    this.start = new Position(arguments[0], arguments[1]);
    this.end = new Position(arguments[2], arguments[3]);
  }
}

class Selection extends Range {
  constructor(anchor, active) {
    super(anchor, active);
    this.anchor = anchor;
    this.active = active;
  }

  get isEmpty() {
    return (
      this.anchor.line === this.active.line &&
      this.anchor.character === this.active.character
    );
  }
}

const registeredCommands = new Map();
const informationMessages = [];
const warningMessages = [];
const errorMessages = [];
const inputBoxQueue = [];
const quickPickQueue = [];
const infoResultQueue = [];
const warningResultQueue = [];

const workspace = {
  workspaceFolders: [],
  fs: {
    async createDirectory(uri) {
      await fs.mkdir(uri.fsPath, { recursive: true });
    },
    async writeFile(uri, content) {
      await fs.mkdir(path.dirname(uri.fsPath), { recursive: true });
      await fs.writeFile(uri.fsPath, content);
    },
    async readFile(uri) {
      return fs.readFile(uri.fsPath);
    },
    async stat(uri) {
      return fs.stat(uri.fsPath);
    }
  },
  asRelativePath(uri) {
    const fsPath = typeof uri === "string" ? uri : uri.fsPath;
    const root = workspace.workspaceFolders[0]?.uri?.fsPath;
    return root ? path.relative(root, fsPath).replace(/\\/g, "/") : fsPath;
  },
  getConfiguration() {
    return {
      get() {
        return undefined;
      },
      update() {
        return Promise.resolve();
      }
    };
  },
  async openTextDocument(uri) {
    return { uri };
  },
  onDidChangeConfiguration() {
    return {
      dispose() {}
    };
  }
};

const window = {
  activeTextEditor: undefined,
  async showInformationMessage(message, ...items) {
    informationMessages.push({ message, items });
    return infoResultQueue.length ? infoResultQueue.shift() : undefined;
  },
  async showWarningMessage(message, ...items) {
    warningMessages.push({ message, items });
    return warningResultQueue.length ? warningResultQueue.shift() : undefined;
  },
  async showErrorMessage(message, ...items) {
    errorMessages.push({ message, items });
    return items.length ? items[0] : undefined;
  },
  async showInputBox() {
    return inputBoxQueue.length ? inputBoxQueue.shift() : undefined;
  },
  async showQuickPick() {
    return quickPickQueue.length ? quickPickQueue.shift() : undefined;
  },
  async showTextDocument(document) {
    return { document };
  },
  registerWebviewViewProvider() {
    return {
      dispose() {}
    };
  }
};

const commands = {
  registerCommand(name, callback) {
    registeredCommands.set(name, callback);
    return {
      dispose() {
        registeredCommands.delete(name);
      }
    };
  },
  async executeCommand(name, ...args) {
    const command = registeredCommands.get(name);
    if (!command) {
      throw new Error(`Command not found: ${name}`);
    }
    return command(...args);
  }
};

const languages = {
  registerInlineCompletionItemProvider() {
    return {
      dispose() {}
    };
  }
};

const env = {
  clipboard: {
    value: "",
    async writeText(text) {
      this.value = text;
    }
  }
};

const __mock = {
  reset() {
    registeredCommands.clear();
    informationMessages.length = 0;
    warningMessages.length = 0;
    errorMessages.length = 0;
    inputBoxQueue.length = 0;
    quickPickQueue.length = 0;
    infoResultQueue.length = 0;
    warningResultQueue.length = 0;
    window.activeTextEditor = undefined;
    env.clipboard.value = "";
  },
  registeredCommands,
  informationMessages,
  warningMessages,
  errorMessages,
  inputBoxQueue,
  quickPickQueue,
  infoResultQueue,
  warningResultQueue
};

module.exports = {
  Uri,
  Position,
  Range,
  Selection,
  workspace,
  window,
  commands,
  languages,
  env,
  __mock,
  ConfigurationTarget: {
    Global: 1
  }
};
