export async function readPdf(file: File) {
  const bytes = await file.arrayBuffer();
  const worker = new Worker(new URL("./pdf.worker.ts", import.meta.url));
  try {
    return await new Promise<string>((resolve, reject) => {
      const timeout = setTimeout(() => reject(Error("Timed out")), 20000);
      worker.onmessage = ({data}) => {
        // PDF.js also posts its own startup messages on the worker channel.
        if (data?.type !== "grow-statement") return;
        clearTimeout(timeout);
        if (typeof data.csv === "string" && data.csv) resolve(data.csv);
        else reject(Error("Unsupported statement"));
      };
      worker.onerror = () => {
        clearTimeout(timeout);
        reject(Error("Could not read file"));
      };
      worker.postMessage(bytes, [bytes]);
    });
  } finally {
    worker.terminate();
  }
}
