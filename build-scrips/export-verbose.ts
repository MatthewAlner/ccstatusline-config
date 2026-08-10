#!/usr/bin/env bun

import { dirname, resolve } from "node:path";

const repoRoot = resolve(dirname(import.meta.dir));
const exportPath = resolve(
  repoRoot,
  "src",
  "verbose",
  "ccstatusline-config.json",
);

const delay = (milliseconds: number) =>
  new Promise((resolveDelay) => setTimeout(resolveDelay, milliseconds));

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

const process = Bun.spawn(["ccstatusline"], {
  cwd: repoRoot,
  terminal,
});

const timeout = setTimeout(() => {
  terminal.write("\x03");
}, 20_000);

const exitCode = await process.exited;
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
