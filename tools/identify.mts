import { identifyPrinter } from "../src/identify.ts";
import { accessCodeFromEnvOrArgv } from "./access-code.mts";

const [host, argvCode] = process.argv.slice(2);
const accessCode = accessCodeFromEnvOrArgv(argvCode);
if (!host || !accessCode) {
  console.error("usage: node tools/identify.mts <host> <access code>");
  process.exit(2);
}
// identifyPrinter pins the presented certificate for this run before the
// credential bearing mqtt connection is opened.
console.log(JSON.stringify(await identifyPrinter(host, accessCode), null, 2));
