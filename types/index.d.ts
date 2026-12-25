/** The command the action runs. All of them only read. */
export type Command = 'plan' | 'audit' | 'validate';

/** The mildest kind of exit status that fails the step. */
export type FailOn = 'error' | 'blocked' | 'changes';

/** The validated inputs of the action. */
export interface Inputs {
  command: Command;
  config: string;
  version: string;
  token: string;
  owners: string[];
  repo: string;
  type: string;
  out: string;
  comment: boolean;
  commentToken: string;
  failOn: FailOn;
  workingDirectory: string;
  verify: boolean;
}

/** The environment of a process. */
export type Env = Record<string, string | undefined>;

/** What a finished process left. */
export interface Execution {
  status: number;
  stdout: string;
  stderr: string;
}

/** Runs a program with an argument array and no shell. */
export type Execute = (
  file: string,
  args: string[],
  options: { cwd: string; env: Env },
) => Promise<Execution>;

/** A change of a plan, as far as the report reads it. */
export interface Change {
  repo?: string;
  key: string;
  risk: string;
  from?: unknown;
  to?: unknown;
  blocked?: string;
  warning?: string;
}

/** A reason Octoform gives for something that did not happen. */
export interface Problem {
  code?: string;
  message: string;
}

/** The part of one owner in a document of `--format json`. */
export interface OwnerEntry {
  owner: string;
  error?: Problem;
  warnings?: Problem[];
  result?: {
    changes?: Change[];
    blocked?: Change[];
    errors?: Array<{ repo: string; message: string }>;
    findings?: Array<{ repository: string; code: string; message: string }>;
    unchecked?: boolean;
  };
}

/** The document `--format json` writes, as far as the report reads it. */
export interface OctoformDocument {
  exitCode: number;
  error?: Problem;
  warnings?: Problem[];
  owners?: OwnerEntry[];
  result?: { owners: Array<{ owner: string; types: number; repos: number }> };
}

/** The numbers of one run. */
export interface Counts {
  changes: number;
  destructive: number;
  blocked: number;
  errors: number;
}

/** A table of the report. Cells are already safe Markdown. */
export interface Table {
  caption: string;
  columns: string[];
  rows: string[][];
}

/** A part of the report under its own heading. */
export interface Section {
  heading: string;
  notes: string[];
  tables: Table[];
}

/** Everything a report says, before it is cut to a size. */
export interface Report {
  header: string[];
  sections: Section[];
  counts: Counts;
}
