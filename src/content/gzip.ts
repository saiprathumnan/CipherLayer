// Some providers gzip-compress the request body client-side before calling
// fetch — discovered live on claude.ai (see conversation): the /completion
// endpoint's body arrives as a raw gzip-magic-byte Uint8Array, not a JSON
// string, which silently defeated the original text-only interceptor (it
// bailed out on anything non-string and sent the untouched original
// through — meaning the actual model-facing request was never sanitized
// at all, while a smaller, uncompressed /title call was, giving a
// misleadingly successful toast). CompressionStream/DecompressionStream are
// standard Web APIs, available in any page context (no extension
// permissions needed) since Chrome 80.

const GZIP_MAGIC_0 = 0x1f;
const GZIP_MAGIC_1 = 0x8b;

export function looksGzipped(bytes: Uint8Array): boolean {
  return bytes.length >= 2 && bytes[0] === GZIP_MAGIC_0 && bytes[1] === GZIP_MAGIC_1;
}

export async function decompressGzip(bytes: Uint8Array<ArrayBuffer>): Promise<string> {
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream("gzip"));
  const buffer = await new Response(stream).arrayBuffer();
  return new TextDecoder().decode(buffer);
}

export async function compressGzip(text: string): Promise<Uint8Array<ArrayBuffer>> {
  const bytes: Uint8Array<ArrayBuffer> = new TextEncoder().encode(text);
  const stream = new Blob([bytes]).stream().pipeThrough(new CompressionStream("gzip"));
  const buffer = await new Response(stream).arrayBuffer();
  return new Uint8Array(buffer);
}
