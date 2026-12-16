// The access code is a credential: prefer it from the environment so it never
// appears in ps output or shell history. An argv code still works, with a warning.
export const accessCodeFromEnvOrArgv = (argvCode: string | undefined): string | undefined => {
  if (process.env.BAMBU_ACCESS_CODE) return process.env.BAMBU_ACCESS_CODE;
  if (argvCode)
    console.error(
      "warning: passing the access code as an argument exposes it in ps output and shell history; set BAMBU_ACCESS_CODE instead"
    );
  return argvCode;
};
