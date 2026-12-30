import { spawnProcess, terminateProcess } from "@getpaseo/plugin/server";

const MAX_OUTPUT_CHARS = 256 * 1024;

export interface CliRun {
  args: string[];
  stdin: string;
  cwd: string;
  timeoutMs: number;
  signal: AbortSignal;
  /** Executable and leading arguments from the provider's Paseo config. */
  command?: readonly string[];
  /** Added on top of the daemon's environment. */
  env?: Record<string, string>;
}

export interface CliResult {
  stdout: string;
  stderr: string;
  exitCode: number | null;
}

export type CliRunner = (run: CliRun) => Promise<CliResult>;

export function cliRunner(defaultCommand: string): CliRunner {
  return (run) =>
    new Promise<CliResult>((resolve) => {
      const [command = defaultCommand, ...leading] = run.command ?? [];
      const child = spawnProcess(command, [...leading, ...run.args], {
        cwd: run.cwd,
        env: { ...process.env, ...run.env },
        stdio: "pipe",
      });
      let stdout = "";
      let stderr = "";
      let settled = false;

      function stop(): void {
        void terminateProcess(child, "SIGKILL").catch(() => undefined);
      }
      function settle(exitCode: number | null): void {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        run.signal.removeEventListener("abort", stop);
        resolve({ stdout, stderr, exitCode });
      }

      const timer = setTimeout(() => {
        stderr += `\ntimed out after ${Math.round(run.timeoutMs / 1000)} s`;
        stop();
      }, run.timeoutMs);
      run.signal.addEventListener("abort", stop, { once: true });
      if (run.signal.aborted) stop();

      child.stdout.setEncoding("utf8");
      child.stdout.on("data", (chunk: string) => {
        stdout += chunk;
        if (stdout.length > MAX_OUTPUT_CHARS) stop();
      });
      child.stderr.setEncoding("utf8");
      child.stderr.on("data", (chunk: string) => {
        if (stderr.length < MAX_OUTPUT_CHARS) stderr += chunk;
      });
      child.on("error", (error) => {
        stderr += error.message;
        settle(null);
      });
      child.on("close", (code) => settle(code));
      // A CLI that exits before reading stdin closes the pipe early; the run result still decides.
      child.stdin.on("error", () => undefined);
      child.stdin.end(run.stdin);
    });
}

const MAX_DETAIL_CHARS = 300;

export function clip(text: string): string {
  return text.length > MAX_DETAIL_CHARS ? `${text.slice(0, MAX_DETAIL_CHARS)}…` : text;
}

export function lastLine(text: string): string {
  return clip(text.trim().split("\n").at(-1) ?? "");
}

/** The JSON objects among a CLI's output lines; anything else is noise. */
export function jsonLines(stdout: string): Array<Record<string, unknown>> {
  const events: Array<Record<string, unknown>> = [];
  for (const line of stdout.split("\n")) {
    if (!line.startsWith("{")) continue;
    try {
      events.push(JSON.parse(line) as Record<string, unknown>);
    } catch {
      // A line cut off by the output cap or a kill.
    }
  }
  return events;
}
