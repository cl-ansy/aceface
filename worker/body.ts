/**
 * The body's text, or null once it runs past the limit. It counts the bytes it
 * reads, since a client can leave content-length out.
 */
export async function readBody(
  request: Request,
  maxBytes: number,
): Promise<string | null> {
  if (request.body === null) {
    return "";
  }
  const stream: ReadableStream<unknown> = request.body;
  const decoder = new TextDecoder();
  let text = "";
  let bytesRead = 0;
  for await (const chunk of stream) {
    if (!ArrayBuffer.isView(chunk)) {
      throw new TypeError("A request body streams bytes");
    }
    bytesRead += chunk.byteLength;
    if (bytesRead > maxBytes) {
      return null;
    }
    text += decoder.decode(chunk, { stream: true });
  }
  return text + decoder.decode();
}
