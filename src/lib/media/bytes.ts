import { File } from 'expo-file-system';

/** Bytes de una imagen local (file://) para subirla. */
export function readImageBytes(uri: string): Promise<ArrayBuffer> {
  return new File(uri).arrayBuffer();
}
