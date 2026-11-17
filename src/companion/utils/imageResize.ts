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
 * Requires the native ImageUtils module; fails cleanly if absent.
 */
export async function resizeAndEncodeImage(
  filePath: string,
  maxLongEdge = 512,
  quality = 85,
): Promise<ResizeResult> {
  const cleanPath = filePath.startsWith('file://')
    ? filePath.replace('file://', '')
    : filePath;

  if (!ImageUtils?.resizeAndEncode) {
    await deleteTemporaryFile(cleanPath);
    throw new Error(
      'ImageUtils native module is not available. Native image downsampling and EXIF stripping is required.',
    );
  }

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

/**
 * Safely unlinks a temporary file without throwing if it does not exist.
 */
export async function deleteTemporaryFile(filePath: string): Promise<boolean> {
  try {
    const cleanPath = filePath.startsWith('file://')
      ? filePath.replace('file://', '')
      : filePath;
    const exists = await RNFS.exists(cleanPath);
    if (exists) {
      await RNFS.unlink(cleanPath);
      return true;
    }
    return false;
  } catch {
    return false;
  }
}
