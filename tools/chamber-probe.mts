import { writeFileSync } from "node:fs";

import { ChamberClient } from "../src/chamber.ts";
import { trustPrinterCertificate } from "../src/identify.ts";
import { MemoryTrustStore } from "../src/trust.ts";
import { accessCodeFromEnvOrArgv } from "./access-code.mts";

const [host, argvCode, count = "3"] = process.argv.slice(2);
const accessCode = accessCodeFromEnvOrArgv(argvCode);
if (!host || !accessCode) {
  console.error("usage: node tools/chamber-probe.mts <host> <access code> [frames]");
  process.exit(2);
}
// explicit trust on first use for this run: pin the certificate the printer
// presents now, before any credential is sent. ChamberClient never pins.
const trustStore = new MemoryTrustStore();
await trustPrinterCertificate(host, trustStore);
const client = new ChamberClient(host, accessCode, console, trustStore);
const started = Date.now();
let n = 0;
client.on("frame", (frame) => {
  n++;
  console.log(
    `frame ${n}: ${frame.length} bytes at +${((Date.now() - started) / 1000).toFixed(2)}s`
  );
  if (n === 1) writeFileSync("/tmp/chamber-probe.jpg", frame);
  if (n >= Number(count)) {
    client.stop();
    console.log("saved first frame to /tmp/chamber-probe.jpg");
  }
});
client.start();
