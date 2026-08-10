#!/usr/bin/env bun

import { dirname, resolve } from "node:path";
import { readdir } from "node:fs/promises";

const repoRoot = resolve(dirname(import.meta.dir));
const configsRoot = resolve(repoRoot, "src");
const selectedFolder = await selectConfigFolder();
const exportPath = resolve(
  configsRoot,
  selectedFolder,
  "ccstatusline-config.json",
);

const delay = (milliseconds: number) =>
  new Promise((resolveDelay) => setTimeout(resolveDelay, milliseconds));

async function selectConfigFolder(): Promise<string> {
  const entries = await readdir(configsRoot, { withFileTypes: true }).catch(
    (error: NodeJS.ErrnoException) => {
      if (error.code === "ENOENT") return [];
      throw error;
    },
  );
  const folders = entries
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .sort((left, right) => left.localeCompare(right));

  console.log("Choose a ccstatusline configuration to export:");
  for (const [index, folder] of folders.entries()) {
    console.log(`  ${index + 1}. Overwrite ${folder}`);
  }
  console.log(`  ${folders.length + 1}. Add a new subfolder`);

  while (true) {
    const answer = prompt("Selection:");
    if (answer === null) {
      console.error("Export cancelled.");
      globalThis.process.exit(1);
    }

    const selection = Number(answer.trim());
    if (selection >= 1 && selection <= folders.length) {
      return folders[selection - 1]!;
    }
    if (selection === folders.length + 1) {
      return promptForNewFolder(folders);
    }

    console.log("Enter one of the listed numbers.");
  }
}

function promptForNewFolder(existingFolders: string[]): string {
  while (true) {
    const answer = prompt("New subfolder name:");
    if (answer === null) {
      console.error("Export cancelled.");
      globalThis.process.exit(1);
    }

    const folder = answer.trim();
    if (!/^[a-zA-Z0-9][a-zA-Z0-9._-]*$/.test(folder)) {
      console.log(
        "Use letters, numbers, dots, underscores, or hyphens; start with a letter or number.",
      );
    } else if (existingFolders.includes(folder)) {
      console.log("That subfolder already exists; select it from the list instead.");
    } else {
      return folder;
    }
  }
}

let output = "";
let stage: "loading" | "opening-export" | "entering-path" | "exporting" | "done" =
  "loading";

const terminal = new Bun.Terminal({
  cols: 100,
  rows: 40,
  data(currentTerminal, data) {
    output = (output + new TextDecoder().decode(data)).slice(-20_000);

    if (stage === "loading" && output.includes("Main Menu")) {
      stage = "opening-export";
      void openExportDialog(currentTerminal);
    } else if (
      stage === "opening-export" &&
      output.includes("Enter the file path to export your configuration to:")
    ) {
      stage = "entering-path";
      void enterExportPath(currentTerminal);
    } else if (stage === "exporting" && output.includes("Config exported to")) {
      stage = "done";
      currentTerminal.write("\x03");
    }
  },
});
terminal.setRawMode(true);
terminal.ref();

async function openExportDialog(currentTerminal: Bun.Terminal) {
  // Export Config is currently the seventh selectable item in the main menu.
  for (let index = 0; index < 6; index += 1) {
    currentTerminal.write("\x1b[B");
    await delay(500);
  }
  currentTerminal.write("\r");
}

async function enterExportPath(currentTerminal: Bun.Terminal) {
  // Clear ccstatusline's default export path one keypress at a time.
  for (let index = 0; index < 64; index += 1) {
    currentTerminal.write("\x7f");
    await delay(100);
  }

  currentTerminal.write(exportPath);
  await delay(50);
  stage = "exporting";
  currentTerminal.write("\r");
}

const childProcess = Bun.spawn(["ccstatusline"], {
  cwd: repoRoot,
  terminal,
});

const timeout = setTimeout(() => {
  terminal.write("\x03");
}, 20_000);

const exitCode = await childProcess.exited;
clearTimeout(timeout);
terminal.close();

if (stage !== "done") {
  console.error("Unable to complete the ccstatusline export through its TUI.");
  const readableOutput = output.replace(/\x1b\[[0-?]*[ -\/]*[@-~]/g, "");
  if (readableOutput.trim()) {
    console.error(readableOutput.trim().slice(-2_000));
  }
  globalThis.process.exit(1);
}

if (exitCode !== 0 && exitCode !== 130) {
  console.error(`ccstatusline exited with code ${exitCode}.`);
  globalThis.process.exit(exitCode);
}

await Bun.file(exportPath).json();
console.log(`Exported ccstatusline configuration to ${exportPath}`);
