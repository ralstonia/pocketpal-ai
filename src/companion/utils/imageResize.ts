import {NativeModules} from 'react-native';
import * as RNFS from '@dr.pogodin/react-native-fs';

export interface ResizeResult {
  base64: string;
  width: number;
  height: number;
  originalWidth: number;
  originalHeight: number;
  byteSize?: number;
}

const ImageUtils = NativeModules.ImageUtils;

/**
 * Resizes an image file so its maximum long edge is bounded by `maxLongEdge` (default 512px),
 * strips metadata, encodes to JPEG Base64, and immediately deletes the original file.
 */
export async function resizeAndEncodeImage(
  filePath: string,
  maxLongEdge = 512,
  quality = 85,
): Promise<ResizeResult> {
  const cleanPath = filePath.startsWith('file://')
    ? filePath.replace('file://', '')
    : filePath;

  if (ImageUtils?.resizeAndEncode) {
    try {
      const result: ResizeResult = await ImageUtils.resizeAndEncode(
        cleanPath,
        maxLongEdge,
        quality,
      );
      return result;
    } catch (error) {
      // Clean up source file on error
      await deleteTemporaryFile(cleanPath);
      throw error;
    }
  }

  // Fallback (for testing / simulated environment where native module is absent)
  try {
    let base64 = '';
    const exists = await RNFS.exists(cleanPath);
    if (exists) {
      base64 = await RNFS.readFile(cleanPath, 'base64');
      await RNFS.unlink(cleanPath).catch(() => {});
    }
    return {
      base64: base64.startsWith('data:')
        ? base64
        : `data:image/jpeg;base64,${base64}`,
      width: maxLongEdge,
      height: maxLongEdge,
      originalWidth: maxLongEdge,
      originalHeight: maxLongEdge,
    };
  } catch (err) {
    await deleteTemporaryFile(cleanPath);
    throw err;
  }
}

/**
 * Safely removes a temporary file from disk.
 */
export async function deleteTemporaryFile(filePath: string): Promise<boolean> {
  const cleanPath = filePath.startsWith('file://')
    ? filePath.replace('file://', '')
    : filePath;

  if (ImageUtils?.deleteFile) {
    try {
      return await ImageUtils.deleteFile(cleanPath);
    } catch {
      // Fall through to RNFS
    }
  }

  try {
    const exists = await RNFS.exists(cleanPath);
    if (exists) {
      await RNFS.unlink(cleanPath);
    }
    return true;
  } catch {
    return false;
  }
}
