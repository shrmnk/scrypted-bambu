import { spawn } from "node:child_process";

import { ChamberClient } from "../src/chamber.ts";
import { FrameFeed } from "../src/feed.ts";
import { trustPrinterCertificate } from "../src/identify.ts";
import {
  chamberInputArguments,
  DEFAULT_ENCODER_ARGUMENTS,
  FRAME_PACING_MS,
  splitArguments,
  STALE_FRAME_MS
} from "../src/pipeline.ts";
import { MemoryTrustStore } from "../src/trust.ts";
import { accessCodeFromEnvOrArgv } from "./access-code.mts";

const [host, argvCode, seconds = "12"] = process.argv.slice(2);
const accessCode = accessCodeFromEnvOrArgv(argvCode);
if (!host || !accessCode) {
  console.error("usage: node tools/stream-check.mts <host> <access code> [seconds]");
  process.exit(2);
}

const feed = new FrameFeed(
  (count) => console.log(`feed clients: ${count}`),
  FRAME_PACING_MS,
  STALE_FRAME_MS
);
// explicit trust on first use for this run: pin the certificate the printer
// presents now, before any credential is sent. ChamberClient never pins.
const trustStore = new MemoryTrustStore();
await trustPrinterCertificate(host, trustStore);
const client = new ChamberClient(host, accessCode, console, trustStore);
client.on("frame", (frame) => feed.push(frame));
client.start();

const url = `http://127.0.0.1:${await feed.listen()}/`;
// rebroadcast's default input prefix
const args = [
  "-hide_banner",
  "-loglevel",
  "warning",
  "-nostats",
  "-fflags",
  "+genpts",
  ...chamberInputArguments(url),
  ...splitArguments(DEFAULT_ENCODER_ARGUMENTS),
  "-progress",
  "pipe:1",
  "-f",
  "null",
  "/dev/null"
];
console.log("ffmpeg", args.join(" "));
const ffmpeg = spawn("ffmpeg", args, { stdio: ["ignore", "pipe", "inherit"] });

const progress: Record<string, string> = {};
ffmpeg.stdout.on("data", (chunk: Buffer) => {
  for (const line of chunk.toString().split("\n")) {
    const [key, value] = line.split("=");
    if (key && value !== undefined) progress[key.trim()] = value.trim();
  }
});

const started = Date.now();
setTimeout(() => ffmpeg.kill("SIGINT"), Number(seconds) * 1000);
// progress is flushed on exit
ffmpeg.on("close", () => {
  console.log(
    `after ${((Date.now() - started) / 1000).toFixed(1)}s wall: frames=${progress.frame} out_time=${progress.out_time}`
  );
  client.stop();
  feed.close();
});
