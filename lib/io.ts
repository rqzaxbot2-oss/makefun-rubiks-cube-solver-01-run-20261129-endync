import fs from "node:fs";
import path from "node:path";

export interface IoConfig {
  inputDir: string;
  outputDir: string;
  outputFilename: string;
  timeBudgetMs: number;
}

export interface CubeInstance {
  id: string;
  relDir: string;
  inputPath: string;
  outputDir: string;
  outputPath: string;
  facelets: string;
}

export interface SolutionRecord {
  instance: CubeInstance;
  moves: string;
}

interface ParsedArgs {
  inputDir?: string;
  outputDir?: string;
  outputFilename?: string;
  timeBudgetMs?: number;
}

const DEFAULT_OUTPUT_FILENAME = "solution.txt";
const DEFAULT_TIME_BUDGET_MS = 55000;
const MAX_WALK_DEPTH = 8;

const INPUT_ENV_KEYS = [
  "MAKEFUN_INPUT_DIR",
  "MAKEFUN_INSTANCE_DIR",
  "MAKEFUN_SET_DIR",
  "MAKEFUN_DATA_DIR",
  "INPUT_DIR",
  "DATA_DIR",
] as const;

const OUTPUT_ENV_KEYS = [
  "MAKEFUN_OUTPUT_DIR",
  "OUTPUT_DIR",
] as const;

const FILENAME_ENV_KEYS = [
  "MAKEFUN_OUTPUT_FILENAME",
  "OUTPUT_FILENAME",
] as const;

const BUDGET_ENV_KEYS = [
  "MAKEFUN_TIME_BUDGET_MS",
  "MAKEFUN_TIME_LIMIT_MS",
  "MAKEFUN_TIMEOUT_MS",
  "TIME_LIMIT_MS",
] as const;

const FALLBACK_INPUT_DIRS = [
  "/input",
  "/in",
  "/data",
  "/work/input",
  "/instances",
  "/set",
  "input",
  "instances",
  "practice",
  "data",
  ".",
] as const;

const IGNORED_DIRS = new Set([
  "node_modules",
  ".git",
  ".makefun",
  "dist",
  "build",
]);

export function compareStrings(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

function readNonEmptyEnv(
  env: NodeJS.ProcessEnv,
  keys: readonly string[],
): string | undefined {
  for (const key of keys) {
    const value = env[key];
    if (typeof value === "string") {
      const trimmed = value.trim();
      if (trimmed.length > 0) {
        return trimmed;
      }
    }
  }
  return undefined;
}

function parsePositiveInt(value: string | undefined): number | undefined {
  if (!value) {
    return undefined;
  }
  const parsed = Number.parseInt(value, 10);
  if (Number.isFinite(parsed) && parsed > 0) {
    return parsed;
  }
  return undefined;
}

function parseCliArgs(argv: readonly string[]): ParsedArgs {
  const result: ParsedArgs = {};
  const positional: string[] = [];

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--input" || arg === "-i" || arg === "--in") {
      const next = argv[i + 1];
      if (next !== undefined) {
        result.inputDir = next;
        i += 1;
      }
    } else if (arg.startsWith("--input=")) {
      result.inputDir = arg.slice("--input=".length);
    } else if (arg === "--output" || arg === "-o" || arg === "--out") {
      const next = argv[i + 1];
      if (next !== undefined) {
        result.outputDir = next;
        i += 1;
      }
    } else if (arg.startsWith("--output=")) {
      result.outputDir = arg.slice("--output=".length);
    } else if (arg === "--output-name" || arg === "--output-filename") {
      const next = argv[i + 1];
      if (next !== undefined) {
        result.outputFilename = next;
        i += 1;
      }
    } else if (arg.startsWith("--output-name=")) {
      result.outputFilename = arg.slice("--output-name=".length);
    } else if (arg.startsWith("--output-filename=")) {
      result.outputFilename = arg.slice("--output-filename=".length);
    } else if (
      arg === "--time-budget-ms" ||
      arg === "--budget-ms" ||
      arg === "--timeout-ms"
    ) {
      const next = argv[i + 1];
      const parsed = parsePositiveInt(next);
      if (parsed !== undefined) {
        result.timeBudgetMs = parsed;
        i += 1;
      }
    } else if (arg.startsWith("--time-budget-ms=")) {
      result.timeBudgetMs = parsePositiveInt(
        arg.slice("--time-budget-ms=".length),
      );
    } else if (arg.startsWith("--budget-ms=")) {
      result.timeBudgetMs = parsePositiveInt(arg.slice("--budget-ms=".length));
    } else if (arg.startsWith("--timeout-ms=")) {
      result.timeBudgetMs = parsePositiveInt(arg.slice("--timeout-ms=".length));
    } else if (!arg.startsWith("-")) {
      positional.push(arg);
    }
  }

  if (!result.inputDir && positional.length >= 1) {
    result.inputDir = positional[0];
  }
  if (!result.outputDir && positional.length >= 2) {
    result.outputDir = positional[1];
  }

  return result;
}

function safeRealpath(targetPath: string): string {
  try {
    return fs.realpathSync(targetPath);
  } catch {
    return path.resolve(targetPath);
  }
}

function isExistingDir(targetPath: string): boolean {
  try {
    return fs.statSync(targetPath).isDirectory();
  } catch {
    return false;
  }
}

export function isValidFaceletString(candidate: string): boolean {
  if (candidate.length !== 54) {
    return false;
  }
  let u = 0;
  let r = 0;
  let f = 0;
  let d = 0;
  let l = 0;
  let b = 0;

  for (let i = 0; i < 54; i += 1) {
    const ch = candidate.charCodeAt(i);
    if (ch === 85) u += 1;
    else if (ch === 82) r += 1;
    else if (ch === 70) f += 1;
    else if (ch === 68) d += 1;
    else if (ch === 76) l += 1;
    else if (ch === 66) b += 1;
    else return false;
  }

  return u === 9 && r === 9 && f === 9 && d === 9 && l === 9 && b === 9;
}

export function parseFaceletString(raw: string): string {
  const compact = raw.replace(/\s+/g, "").toUpperCase();
  if (isValidFaceletString(compact)) {
    return compact;
  }

  const lines = raw.split(/\r?\n/);
  for (const line of lines) {
    const trimmed = line.trim();
    if (trimmed.length === 0 || trimmed.startsWith("#")) {
      continue;
    }
    const candidate = trimmed.replace(/\s+/g, "").toUpperCase();
    if (isValidFaceletString(candidate)) {
      return candidate;
    }
  }

  throw new Error(
    `Invalid cube facelet string (expected 54 characters from URFDLB, got length ${compact.length})`,
  );
}

export function discoverCubeFiles(
  inputDir: string,
  excludeDir?: string,
): string[] {
  const rootPath = path.resolve(inputDir);
  const excludedReal = excludeDir ? safeRealpath(excludeDir) : undefined;
  const found: string[] = [];
  const visitedDirs = new Set<string>();

  let rootStat: fs.Stats;
  try {
    rootStat = fs.statSync(rootPath);
  } catch {
    return found;
  }

  if (rootStat.isFile()) {
    return [rootPath];
  }

  function walk(currentDir: string, depth: number): void {
    if (depth > MAX_WALK_DEPTH) {
      return;
    }
    const realDir = safeRealpath(currentDir);
    if (excludedReal && realDir === excludedReal) {
      return;
    }
    if (visitedDirs.has(realDir)) {
      return;
    }
    visitedDirs.add(realDir);

    let entries: fs.Dirent[];
    try {
      entries = fs.readdirSync(currentDir, { withFileTypes: true });
    } catch {
      return;
    }

    entries.sort((a, b) => compareStrings(a.name, b.name));

    for (const entry of entries) {
      const fullPath = path.join(currentDir, entry.name);
      if (entry.isDirectory()) {
        if (
          entry.name.startsWith(".") ||
          IGNORED_DIRS.has(entry.name)
        ) {
          continue;
        }
        walk(fullPath, depth + 1);
      } else if (entry.isFile()) {
        if (entry.name === "cube.txt") {
          found.push(fullPath);
        }
      } else if (entry.isSymbolicLink()) {
        try {
          const stat = fs.statSync(fullPath);
          if (stat.isDirectory()) {
            if (
              !entry.name.startsWith(".") &&
              !IGNORED_DIRS.has(entry.name)
            ) {
              walk(fullPath, depth + 1);
            }
          } else if (stat.isFile() && entry.name === "cube.txt") {
            found.push(fullPath);
          }
        } catch {
          // Ignore broken symlinks
        }
      }
    }
  }

  walk(rootPath, 0);
  found.sort(compareStrings);
  return found;
}

function detectFallbackInputDir(outputDir: string): string {
  for (const candidate of FALLBACK_INPUT_DIRS) {
    const resolved = path.resolve(candidate);
    if (!isExistingDir(resolved)) {
      continue;
    }
    if (discoverCubeFiles(resolved, outputDir).length > 0) {
      return resolved;
    }
  }
  for (const candidate of FALLBACK_INPUT_DIRS) {
    const resolved = path.resolve(candidate);
    if (isExistingDir(resolved)) {
      return resolved;
    }
  }
  return process.cwd();
}

export function resolveIoConfig(
  argv: readonly string[] = process.argv.slice(2),
  env: NodeJS.ProcessEnv = process.env,
): IoConfig {
  const cli = parseCliArgs(argv);

  const outputRaw =
    cli.outputDir ??
    readNonEmptyEnv(env, OUTPUT_ENV_KEYS) ??
    (isExistingDir("/output") ? "/output" : "output");
  const outputDir = path.resolve(outputRaw);

  const inputRaw = cli.inputDir ?? readNonEmptyEnv(env, INPUT_ENV_KEYS);
  const inputDir = inputRaw
    ? path.resolve(inputRaw)
    : detectFallbackInputDir(outputDir);

  const outputFilename =
    cli.outputFilename ??
    readNonEmptyEnv(env, FILENAME_ENV_KEYS) ??
    DEFAULT_OUTPUT_FILENAME;

  const envBudget = parsePositiveInt(readNonEmptyEnv(env, BUDGET_ENV_KEYS));
  const timeBudgetMs = cli.timeBudgetMs ?? envBudget ?? DEFAULT_TIME_BUDGET_MS;

  return {
    inputDir,
    outputDir,
    outputFilename,
    timeBudgetMs,
  };
}

function normalizeRelPath(relPath: string): string {
  if (!relPath || relPath === ".") {
    return "";
  }
  return relPath.split(path.sep).join("/");
}

function discoverFlatCubeTextFiles(inputDir: string): string[] {
  let entries: fs.Dirent[];
  try {
    entries = fs.readdirSync(inputDir, { withFileTypes: true });
  } catch {
    return [];
  }
  entries.sort((a, b) => compareStrings(a.name, b.name));

  const validFiles: string[] = [];
  for (const entry of entries) {
    if (!entry.isFile() || !entry.name.endsWith(".txt")) {
      continue;
    }
    const fullPath = path.join(inputDir, entry.name);
    try {
      const content = fs.readFileSync(fullPath, "utf8");
      const compact = content.replace(/\s+/g, "").toUpperCase();
      if (isValidFaceletString(compact)) {
        validFiles.push(fullPath);
      }
    } catch {
      // Ignore unreadable files
    }
  }
  return validFiles;
}

export function discoverInstances(config: IoConfig): CubeInstance[] {
  const inputRoot = path.resolve(config.inputDir);
  const outputRoot = path.resolve(config.outputDir);
  const cubeFiles = discoverCubeFiles(inputRoot, outputRoot);
  const instances: CubeInstance[] = [];

  if (cubeFiles.length > 0) {
    const inputIsFile =
      cubeFiles.length === 1 && cubeFiles[0] === inputRoot;

    for (const filePath of cubeFiles) {
      const raw = fs.readFileSync(filePath, "utf8");
      const facelets = parseFaceletString(raw);
      const relDir = inputIsFile
        ? ""
        : normalizeRelPath(path.relative(inputRoot, path.dirname(filePath)));
      const id = relDir.length > 0 ? relDir : path.parse(filePath).name;
      const instanceOutputDir =
        relDir.length > 0 ? path.join(outputRoot, relDir) : outputRoot;
      const outputPath = path.join(instanceOutputDir, config.outputFilename);

      instances.push({
        id,
        relDir,
        inputPath: filePath,
        outputDir: instanceOutputDir,
        outputPath,
        facelets,
      });
    }
  } else if (isExistingDir(inputRoot)) {
    const flatFiles = discoverFlatCubeTextFiles(inputRoot);
    for (const filePath of flatFiles) {
      const raw = fs.readFileSync(filePath, "utf8");
      const facelets = parseFaceletString(raw);
      const baseName = path.parse(filePath).name;
      const outputPath =
        flatFiles.length === 1
          ? path.join(outputRoot, config.outputFilename)
          : path.join(outputRoot, `${baseName}.txt`);

      instances.push({
        id: baseName,
        relDir: "",
        inputPath: filePath,
        outputDir: outputRoot,
        outputPath,
        facelets,
      });
    }
  }

  instances.sort((a, b) => {
    const dirCmp = compareStrings(a.relDir, b.relDir);
    if (dirCmp !== 0) {
      return dirCmp;
    }
    const idCmp = compareStrings(a.id, b.id);
    if (idCmp !== 0) {
      return idCmp;
    }
    return compareStrings(a.inputPath, b.inputPath);
  });

  return instances;
}

export function normalizeMoveString(moves: string): string {
  const trimmed = moves.trim();
  if (trimmed.length === 0) {
    return "";
  }
  return trimmed.replace(/\s+/g, " ");
}

export function countMoves(moves: string): number {
  const normalized = normalizeMoveString(moves);
  if (normalized.length === 0) {
    return 0;
  }
  return normalized.split(" ").length;
}

export function ensureOutputDir(outputDir: string): void {
  fs.mkdirSync(path.resolve(outputDir), { recursive: true });
}

export function writeSolution(instance: CubeInstance, moves: string): void {
  ensureOutputDir(instance.outputDir);
  const normalized = normalizeMoveString(moves);
  const payload = normalized.length > 0 ? `${normalized}\n` : "\n";
  fs.writeFileSync(instance.outputPath, payload, "utf8");
}

export function writeAllSolutions(records: readonly SolutionRecord[]): void {
  const ordered = [...records].sort((a, b) =>
    compareStrings(a.instance.id, b.instance.id),
  );
  for (const record of ordered) {
    writeSolution(record.instance, record.moves);
  }
}