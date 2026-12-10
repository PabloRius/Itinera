/** Bytes de una imagen local (blob:) para subirla. */
export async function readImageBytes(uri: string): Promise<ArrayBuffer> {
  return (await fetch(uri)).arrayBuffer();
}
