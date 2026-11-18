import * as RNFS from '@dr.pogodin/react-native-fs';
import {makeAutoObservable, runInAction} from 'mobx';
import {Model} from '../../utils/types';
import {
  CuratedModelEntry,
  CuratedModelId,
  registerVerificationStatusChecker,
} from './curatedModels';

export type VerificationFailureReason =
  | 'missing'
  | 'size_mismatch'
  | 'checksum_mismatch'
  | 'io_error';

export interface FileVerificationResult {
  verified: boolean;
  filePath: string;
  expectedSize: number;
  actualSize?: number;
  expectedSha256: string;
  actualSha256?: string;
  reason?: VerificationFailureReason;
  error?: string;
  fromCache?: boolean;
}

export interface ModelPairVerificationResult {
  isVerified: boolean;
  modelResult: FileVerificationResult;
  projectorResult: FileVerificationResult;
  errors: string[];
}

interface VerificationCacheEntry {
  filePath: string;
  fileSize: number;
  mtimeMs: number;
  sha256: string;
  verified: boolean;
  verifiedAt: number;
}

// In-memory trustworthy verification cache
const verificationCache = new Map<string, VerificationCacheEntry>();

/**
 * Invalidates the verification cache for a single file or completely.
 */
export function invalidateModelVerificationCache(filePath?: string): void {
  if (filePath) {
    verificationCache.delete(filePath);
  } else {
    verificationCache.clear();
  }
}

/**
 * Verifies a single file's presence, exact byte size, and SHA-256 digest on disk.
 * Caches trustworthy results using path, size, and modified time (mtime).
 */
export async function verifyFileIntegrity(
  filePath: string,
  expectedSize: number,
  expectedSha256: string,
  options?: {forceRecheck?: boolean},
): Promise<FileVerificationResult> {
  const normalizedExpectedHash = expectedSha256.trim().toLowerCase();

  try {
    const fileExists = await RNFS.exists(filePath);
    if (!fileExists) {
      invalidateModelVerificationCache(filePath);
      return {
        verified: false,
        filePath,
        expectedSize,
        expectedSha256: normalizedExpectedHash,
        reason: 'missing',
        error: `File does not exist at ${filePath}`,
      };
    }

    const stats = await RNFS.stat(filePath);
    const actualSize = Number(stats.size);
    const mtimeMs = stats.mtime ? new Date(stats.mtime).getTime() : 0;

    // Reject byte-size mismatches immediately without expensive hashing
    if (actualSize !== expectedSize) {
      invalidateModelVerificationCache(filePath);
      return {
        verified: false,
        filePath,
        expectedSize,
        actualSize,
        expectedSha256: normalizedExpectedHash,
        reason: 'size_mismatch',
        error: `Size mismatch: expected ${expectedSize} bytes, got ${actualSize} bytes`,
      };
    }

    // Check cached verification if valid and not modified
    if (!options?.forceRecheck) {
      const cached = verificationCache.get(filePath);
      if (
        cached &&
        cached.fileSize === actualSize &&
        cached.mtimeMs === mtimeMs &&
        cached.sha256 === normalizedExpectedHash &&
        cached.verified
      ) {
        return {
          verified: true,
          filePath,
          expectedSize,
          actualSize,
          expectedSha256: normalizedExpectedHash,
          actualSha256: cached.sha256,
          fromCache: true,
        };
      }
    }

    // Compute real SHA-256 hash on disk
    const rawHash = await RNFS.hash(filePath, 'sha256');
    const actualSha256 = (rawHash || '').trim().toLowerCase();

    if (actualSha256 !== normalizedExpectedHash) {
      invalidateModelVerificationCache(filePath);
      return {
        verified: false,
        filePath,
        expectedSize,
        actualSize,
        expectedSha256: normalizedExpectedHash,
        actualSha256,
        reason: 'checksum_mismatch',
        error: `Checksum mismatch: expected ${normalizedExpectedHash}, got ${actualSha256}`,
      };
    }

    // Cache trustworthy verification
    verificationCache.set(filePath, {
      filePath,
      fileSize: actualSize,
      mtimeMs,
      sha256: actualSha256,
      verified: true,
      verifiedAt: Date.now(),
    });

    return {
      verified: true,
      filePath,
      expectedSize,
      actualSize,
      expectedSha256: normalizedExpectedHash,
      actualSha256,
      fromCache: false,
    };
  } catch (err: any) {
    invalidateModelVerificationCache(filePath);
    return {
      verified: false,
      filePath,
      expectedSize,
      expectedSha256: normalizedExpectedHash,
      reason: 'io_error',
      error: err?.message || 'IO error during verification',
    };
  }
}

export interface VerifyModelPairOptions {
  forceRecheck?: boolean;
  getModelFullPath?: (model: Model) => Promise<string>;
}

/**
 * Resolves the full filesystem path for a model using the provided resolver
 * or falling back to ModelStore.
 */
async function resolveModelPath(
  model: Model,
  customResolver?: (model: Model) => Promise<string>,
): Promise<string> {
  if (customResolver) {
    return customResolver(model);
  }

  const {modelStore} = require('../../store/ModelStore');
  return modelStore.getModelFullPath(model);
}

/**
 * Verifies both the vision model and its matching projector file on disk.
 */
export async function verifyModelPairFiles(
  entry: CuratedModelEntry,
  storeModels: Model[],
  options?: VerifyModelPairOptions,
): Promise<ModelPairVerificationResult> {
  const model = storeModels.find(m => m.id === entry.modelKey);
  const projector = storeModels.find(m => m.id === entry.projectorKey);

  if (!model || !projector) {
    return {
      isVerified: false,
      modelResult: {
        verified: false,
        filePath: '',
        expectedSize: entry.modelFile.size,
        expectedSha256: entry.modelFile.sha256,
        reason: 'missing',
        error: 'Model entry missing from store',
      },
      projectorResult: {
        verified: false,
        filePath: '',
        expectedSize: entry.projectorFile.size,
        expectedSha256: entry.projectorFile.sha256,
        reason: 'missing',
        error: 'Projector entry missing from store',
      },
      errors: ['Model pair not registered in store'],
    };
  }

  let modelPath = '';
  let projPath = '';
  try {
    modelPath = await resolveModelPath(model, options?.getModelFullPath);
    projPath = await resolveModelPath(projector, options?.getModelFullPath);
  } catch (err: any) {
    return {
      isVerified: false,
      modelResult: {
        verified: false,
        filePath: modelPath,
        expectedSize: entry.modelFile.size,
        expectedSha256: entry.modelFile.sha256,
        reason: 'io_error',
        error: err?.message,
      },
      projectorResult: {
        verified: false,
        filePath: projPath,
        expectedSize: entry.projectorFile.size,
        expectedSha256: entry.projectorFile.sha256,
        reason: 'io_error',
        error: err?.message,
      },
      errors: [err?.message || 'Failed to resolve model paths'],
    };
  }

  const [modelResult, projectorResult] = await Promise.all([
    verifyFileIntegrity(
      modelPath,
      entry.modelFile.size,
      entry.modelFile.sha256,
      options,
    ),
    verifyFileIntegrity(
      projPath,
      entry.projectorFile.size,
      entry.projectorFile.sha256,
      options,
    ),
  ]);

  const errors: string[] = [];
  if (!modelResult.verified && modelResult.error) {
    errors.push(`Model (${entry.modelFile.filename}): ${modelResult.error}`);
  }
  if (!projectorResult.verified && projectorResult.error) {
    errors.push(
      `Projector (${entry.projectorFile.filename}): ${projectorResult.error}`,
    );
  }

  return {
    isVerified: modelResult.verified && projectorResult.verified,
    modelResult,
    projectorResult,
    errors,
  };
}

/**
 * Reactive registry of verified model pairs for fast synchronous UI checks.
 */
class ModelVerificationRegistry {
  verifiedPairs: Map<CuratedModelId, boolean> = new Map();
  verificationErrors: Map<CuratedModelId, string> = new Map();

  constructor() {
    makeAutoObservable(this);
  }

  isPairVerified(id: CuratedModelId): boolean {
    return this.verifiedPairs.get(id) === true;
  }

  hasRecordedVerification(id: CuratedModelId): boolean {
    return this.verifiedPairs.has(id);
  }

  getPairError(id: CuratedModelId): string | undefined {
    return this.verificationErrors.get(id);
  }

  setPairVerified(id: CuratedModelId, verified: boolean, error?: string): void {
    this.verifiedPairs.set(id, verified);
    if (error) {
      this.verificationErrors.set(id, error);
    } else {
      this.verificationErrors.delete(id);
    }
  }

  clear(): void {
    this.verifiedPairs.clear();
    this.verificationErrors.clear();
  }
}

export const modelVerificationRegistry = new ModelVerificationRegistry();

// Connect verification registry to curatedModels readiness check
if (typeof registerVerificationStatusChecker === 'function') {
  registerVerificationStatusChecker(id =>
    modelVerificationRegistry.isPairVerified(id),
  );
}

/**
 * Checks file integrity for a model pair and records the result in the registry.
 */
export async function checkAndRecordPairVerification(
  entry: CuratedModelEntry,
  storeModels: Model[],
  options?: {forceRecheck?: boolean},
): Promise<boolean> {
  const result = await verifyModelPairFiles(entry, storeModels, options);
  runInAction(() => {
    modelVerificationRegistry.setPairVerified(
      entry.id,
      result.isVerified,
      result.errors.length > 0 ? result.errors.join('; ') : undefined,
    );
  });
  return result.isVerified;
}
