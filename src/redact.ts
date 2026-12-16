// only logged copies of URLs go through here. the functional RTSP URL
// handed to Scrypted keeps its credentials so the stream works.
export const redactUrl = (url: string | undefined): string | undefined => {
  if (!url) return url;
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return url;
  }
  if (!parsed.username && !parsed.password) return url;
  parsed.username = "***";
  parsed.password = "";
  return parsed.toString();
};
