#!/usr/bin/env node

const fs = require("fs");
const path = require("path");
const os = require("os");

const VERSION = require("../package.json").version;

// Target configurations
const TARGETS = {
  claude: {
    name: "Claude Code",
    getPath: () => path.join(process.cwd(), ".mcp.json"),
    checkParent: () => true,
  },
  cursor: {
    name: "Cursor (project)",
    getPath: () => path.join(process.cwd(), ".cursor", "mcp.json"),
    checkParent: () => true,
    createParent: true,
  },
  "cursor-global": {
    name: "Cursor (global)",
    getPath: () => path.join(os.homedir(), ".cursor", "mcp.json"),
    checkParent: () => fs.existsSync(path.join(os.homedir(), ".cursor")),
    parentPath: () => path.join(os.homedir(), ".cursor"),
  },
  windsurf: {
    name: "Windsurf",
    getPath: () =>
      path.join(os.homedir(), ".codeium", "windsurf", "mcp_config.json"),
    checkParent: () =>
      fs.existsSync(path.join(os.homedir(), ".codeium", "windsurf")),
    parentPath: () => path.join(os.homedir(), ".codeium", "windsurf"),
  },
};

function expandPath(inputPath) {
  if (inputPath.startsWith("~")) {
    return path.join(os.homedir(), inputPath.slice(1));
  }
  return path.resolve(inputPath);
}

function isUrl(str) {
  return str.startsWith("http://") || str.startsWith("https://");
}

function parseArgs() {
  const args = process.argv.slice(2);
  const result = {
    targets: ["claude"],
    source: null,
    force: false,
    help: false,
    version: false,
  };

  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (arg === "--help" || arg === "-h") {
      result.help = true;
    } else if (arg === "--version" || arg === "-v") {
      result.version = true;
    } else if (arg === "--force" || arg === "-f") {
      result.force = true;
    } else if (arg === "--target" || arg === "-t") {
      const target = args[++i];
      if (!target || target.startsWith("-")) {
        console.error("--target requires a value");
        console.error(
          `Available targets: ${Object.keys(TARGETS).join(", ")}, all`
        );
        process.exit(1);
      } else if (target === "all") {
        result.targets = Object.keys(TARGETS);
      } else if (TARGETS[target]) {
        result.targets = [target];
      } else {
        console.error(`Unknown target: ${target}`);
        console.error(
          `Available targets: ${Object.keys(TARGETS).join(", ")}, all`
        );
        process.exit(1);
      }
    } else if (arg === "--source" || arg === "-s") {
      const source = args[++i];
      if (!source || source.startsWith("-")) {
        console.error("--source requires a path or URL");
        process.exit(1);
      }
      result.source = source;
    } else if (!arg.startsWith("-")) {
      // Positional argument = source
      result.source = arg;
    } else {
      console.error(`Unknown option: ${arg}`);
      console.error("Run with --help for usage information");
      process.exit(1);
    }
  }

  return result;
}

function showHelp() {
  console.log(`
init-mcp v${VERSION}

Copy MCP configuration to AI coding tools.

Usage:
  npx init-mcp <source> [options]
  npx init-mcp --source <path-or-url> [options]

Arguments:
  source                 Path to local config file or URL to fetch from
                         Examples: ~/.mcp.json, ./config.json, https://...

Options:
  -s, --source <path>    Source config (file path or URL)
  -t, --target <target>  Target tool (default: claude)
                         Available: claude, cursor, cursor-global, windsurf, all
  -f, --force            Overwrite existing config files
  -h, --help             Show this help message
  -v, --version          Show version number

Examples:
  npx init-mcp ~/.mcp.json                    # Copy from local file
  npx init-mcp ~/.mcp.json --target all       # Copy to all tools
  npx init-mcp https://gist.github.com/.../raw/.mcp.json
  npx init-mcp ./config.json --target cursor --force

Targets:
  claude         .mcp.json (project)
  cursor         .cursor/mcp.json (project)
  cursor-global  ~/.cursor/mcp.json (user)
  windsurf       ~/.codeium/windsurf/mcp_config.json (user)
`);
}

async function loadConfig(source) {
  if (isUrl(source)) {
    console.log(`Fetching config from URL...`);
    const response = await fetch(source);
    if (!response.ok) {
      throw new Error(`HTTP ${response.status}: ${response.statusText}`);
    }
    return await response.text();
  } else {
    const filePath = expandPath(source);
    console.log(`Reading config from ${source}...`);
    if (!fs.existsSync(filePath)) {
      throw new Error(`File not found: ${filePath}`);
    }
    return fs.readFileSync(filePath, "utf-8");
  }
}

async function main() {
  const options = parseArgs();

  if (options.help) {
    showHelp();
    process.exit(0);
  }

  if (options.version) {
    console.log(VERSION);
    process.exit(0);
  }

  if (!options.source) {
    console.error("Error: Source config required");
    console.error("");
    console.error("Usage: npx init-mcp <source> [options]");
    console.error("");
    console.error("Examples:");
    console.error("  npx init-mcp ~/.mcp.json");
    console.error(
      "  npx init-mcp https://gist.githubusercontent.com/.../raw/.mcp.json"
    );
    console.error("");
    console.error("Run with --help for more information");
    process.exit(1);
  }

  let config;
  try {
    config = await loadConfig(options.source);
    JSON.parse(config); // Validate JSON
  } catch (error) {
    console.error(`✗ Failed to load config: ${error.message}`);
    process.exit(1);
  }

  console.log("");

  let created = 0;
  let skipped = 0;

  for (const targetKey of options.targets) {
    const target = TARGETS[targetKey];
    const targetPath = target.getPath();
    const relativePath = targetPath.replace(os.homedir(), "~");

    // Check if parent directory exists
    if (!target.checkParent()) {
      console.log(
        `⊘ Skipped ${target.name} (${target
          .parentPath()
          .replace(os.homedir(), "~")} does not exist)`
      );
      skipped++;
      continue;
    }

    // Check if file already exists
    if (fs.existsSync(targetPath) && !options.force) {
      console.log(
        `⚠ Skipped ${relativePath} (already exists, use --force to overwrite)`
      );
      skipped++;
      continue;
    }

    // Create parent directory if needed
    const parentDir = path.dirname(targetPath);
    if (!fs.existsSync(parentDir)) {
      if (target.createParent) {
        fs.mkdirSync(parentDir, { recursive: true });
      } else {
        console.log(
          `⊘ Skipped ${target.name} (${parentDir.replace(
            os.homedir(),
            "~"
          )} does not exist)`
        );
        skipped++;
        continue;
      }
    }

    // Write config
    fs.writeFileSync(targetPath, config);
    console.log(`✓ Created ${relativePath}`);
    created++;
  }

  console.log("");
  if (created > 0) {
    console.log(
      `Done! Created ${created} config file${created > 1 ? "s" : ""}.`
    );
  } else {
    console.log("No files were created.");
  }
}

main();
