import { extractStatement } from "./statement";

self.onmessage = async ({data}: MessageEvent<ArrayBuffer>) => {
  try {
    self.postMessage({type: "grow-statement", csv: await extractStatement(new Uint8Array(data))});
  } catch {
    self.postMessage({type: "grow-statement", csv: ""});
  }
};
