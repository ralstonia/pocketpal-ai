import * as RNFS from '@dr.pogodin/react-native-fs';
import {
  verifyFileIntegrity,
  verifyModelPairFiles,
  invalidateModelVerificationCache,
  modelVerificationRegistry,
  checkAndRecordPairVerification,
} from '../models/modelVerification';
import {
  STANDARD_CURATED_MODEL,
  ALTERNATIVE_CURATED_MODEL,
} from '../models/curatedModels';
import {Model} from '../../utils/types';
import {modelStore} from '../../store/ModelStore';

jest.mock('../../store/ModelStore', () => ({
  modelStore: {
    getModelFullPath: jest.fn(),
  },
}));

describe('Model File Integrity Verification', () => {
  const standardModelPath = '/data/models/SmolVLM-500M-Instruct-Q8_0.gguf';
  const standardProjPath =
    '/data/models/mmproj-SmolVLM-500M-Instruct-Q8_0.gguf';

  const expectedModelSize = STANDARD_CURATED_MODEL.modelFile.size;
  const expectedModelSha = STANDARD_CURATED_MODEL.modelFile.sha256;
  const expectedProjSize = STANDARD_CURATED_MODEL.projectorFile.size;
  const expectedProjSha = STANDARD_CURATED_MODEL.projectorFile.sha256;

  beforeEach(() => {
    jest.clearAllMocks();
    invalidateModelVerificationCache();
    modelVerificationRegistry.clear();
  });

  describe('verifyFileIntegrity', () => {
    it('fails when model file is missing on disk', async () => {
      (RNFS.exists as jest.Mock).mockResolvedValueOnce(false);

      const result = await verifyFileIntegrity(
        standardModelPath,
        expectedModelSize,
        expectedModelSha,
      );

      expect(result.verified).toBe(false);
      expect(result.reason).toBe('missing');
      expect(result.error).toContain('File does not exist');
      expect(RNFS.stat).not.toHaveBeenCalled();
      expect(RNFS.hash).not.toHaveBeenCalled();
    });

    it('fails fast on partial file or size mismatch without hashing', async () => {
      (RNFS.exists as jest.Mock).mockResolvedValueOnce(true);
      (RNFS.stat as jest.Mock).mockResolvedValueOnce({
        size: expectedModelSize - 1024,
        mtime: new Date('2026-11-18T10:00:00Z'),
      });

      const result = await verifyFileIntegrity(
        standardModelPath,
        expectedModelSize,
        expectedModelSha,
      );

      expect(result.verified).toBe(false);
      expect(result.reason).toBe('size_mismatch');
      expect(result.actualSize).toBe(expectedModelSize - 1024);
      expect(result.error).toContain('Size mismatch');
      expect(RNFS.hash).not.toHaveBeenCalled();
    });

    it('fails when checksum does not match expected SHA-256', async () => {
      (RNFS.exists as jest.Mock).mockResolvedValueOnce(true);
      (RNFS.stat as jest.Mock).mockResolvedValueOnce({
        size: expectedModelSize,
        mtime: new Date('2026-11-18T10:00:00Z'),
      });
      (RNFS.hash as jest.Mock).mockResolvedValueOnce(
        '0000000000000000000000000000000000000000000000000000000000000000',
      );

      const result = await verifyFileIntegrity(
        standardModelPath,
        expectedModelSize,
        expectedModelSha,
      );

      expect(result.verified).toBe(false);
      expect(result.reason).toBe('checksum_mismatch');
      expect(result.error).toContain('Checksum mismatch');
    });

    it('verifies a valid file and caches the trustworthy result', async () => {
      const mtime = new Date('2026-11-18T10:00:00Z');
      (RNFS.exists as jest.Mock).mockResolvedValue(true);
      (RNFS.stat as jest.Mock).mockResolvedValue({
        size: expectedModelSize,
        mtime,
      });
      (RNFS.hash as jest.Mock).mockResolvedValue(expectedModelSha);

      // First verification: computes hash
      const firstResult = await verifyFileIntegrity(
        standardModelPath,
        expectedModelSize,
        expectedModelSha,
      );
      expect(firstResult.verified).toBe(true);
      expect(firstResult.fromCache).toBe(false);
      expect(RNFS.hash).toHaveBeenCalledTimes(1);

      // Second verification: served from trustworthy cache without rehashing
      const secondResult = await verifyFileIntegrity(
        standardModelPath,
        expectedModelSize,
        expectedModelSha,
      );
      expect(secondResult.verified).toBe(true);
      expect(secondResult.fromCache).toBe(true);
      expect(RNFS.hash).toHaveBeenCalledTimes(1);
    });

    it('invalidates cache when file modification time changes', async () => {
      (RNFS.exists as jest.Mock).mockResolvedValue(true);
      (RNFS.stat as jest.Mock).mockResolvedValueOnce({
        size: expectedModelSize,
        mtime: new Date('2026-11-18T10:00:00Z'),
      });
      (RNFS.hash as jest.Mock).mockResolvedValue(expectedModelSha);

      await verifyFileIntegrity(
        standardModelPath,
        expectedModelSize,
        expectedModelSha,
      );
      expect(RNFS.hash).toHaveBeenCalledTimes(1);

      // File modified on disk (different mtime)
      (RNFS.stat as jest.Mock).mockResolvedValueOnce({
        size: expectedModelSize,
        mtime: new Date('2026-11-18T11:00:00Z'),
      });

      const recheckedResult = await verifyFileIntegrity(
        standardModelPath,
        expectedModelSize,
        expectedModelSha,
      );
      expect(recheckedResult.verified).toBe(true);
      expect(recheckedResult.fromCache).toBe(false);
      expect(RNFS.hash).toHaveBeenCalledTimes(2);
    });

    it('force recheck bypasses cache', async () => {
      const mtime = new Date('2026-11-18T10:00:00Z');
      (RNFS.exists as jest.Mock).mockResolvedValue(true);
      (RNFS.stat as jest.Mock).mockResolvedValue({
        size: expectedModelSize,
        mtime,
      });
      (RNFS.hash as jest.Mock).mockResolvedValue(expectedModelSha);

      await verifyFileIntegrity(
        standardModelPath,
        expectedModelSize,
        expectedModelSha,
      );
      expect(RNFS.hash).toHaveBeenCalledTimes(1);

      await verifyFileIntegrity(
        standardModelPath,
        expectedModelSize,
        expectedModelSha,
        {forceRecheck: true},
      );
      expect(RNFS.hash).toHaveBeenCalledTimes(2);
    });

    it('explicit cache invalidation removes cached status', async () => {
      const mtime = new Date('2026-11-18T10:00:00Z');
      (RNFS.exists as jest.Mock).mockResolvedValue(true);
      (RNFS.stat as jest.Mock).mockResolvedValue({
        size: expectedModelSize,
        mtime,
      });
      (RNFS.hash as jest.Mock).mockResolvedValue(expectedModelSha);

      await verifyFileIntegrity(
        standardModelPath,
        expectedModelSize,
        expectedModelSha,
      );
      expect(RNFS.hash).toHaveBeenCalledTimes(1);

      invalidateModelVerificationCache(standardModelPath);

      await verifyFileIntegrity(
        standardModelPath,
        expectedModelSize,
        expectedModelSha,
      );
      expect(RNFS.hash).toHaveBeenCalledTimes(2);
    });
  });

  describe('verifyModelPairFiles', () => {
    const mockStoreModels = [
      {
        id: STANDARD_CURATED_MODEL.modelKey,
        isDownloaded: true,
      } as Model,
      {
        id: STANDARD_CURATED_MODEL.projectorKey,
        isDownloaded: true,
      } as Model,
    ];

    it('fails when store models do not include model or projector', async () => {
      const result = await verifyModelPairFiles(STANDARD_CURATED_MODEL, []);
      expect(result.isVerified).toBe(false);
      expect(result.errors).toContain('Model pair not registered in store');
    });

    it('fails when projector fails integrity check even if model passes', async () => {
      jest.spyOn(modelStore, 'getModelFullPath').mockImplementation(async m => {
        if (m.id === STANDARD_CURATED_MODEL.modelKey) {
          return standardModelPath;
        }
        return standardProjPath;
      });

      (RNFS.exists as jest.Mock).mockResolvedValue(true);
      (RNFS.stat as jest.Mock).mockImplementation(async (path: string) => {
        if (path === standardModelPath) {
          return {size: expectedModelSize, mtime: new Date()};
        }
        // Projector size mismatch
        return {size: 1000, mtime: new Date()};
      });
      (RNFS.hash as jest.Mock).mockResolvedValue(expectedModelSha);

      const result = await verifyModelPairFiles(
        STANDARD_CURATED_MODEL,
        mockStoreModels,
      );

      expect(result.isVerified).toBe(false);
      expect(result.modelResult.verified).toBe(true);
      expect(result.projectorResult.verified).toBe(false);
      expect(result.errors.length).toBeGreaterThan(0);
      expect(result.errors[0]).toContain('Projector');
    });

    it('succeeds when both model and projector pass integrity verification', async () => {
      jest.spyOn(modelStore, 'getModelFullPath').mockImplementation(async m => {
        if (m.id === STANDARD_CURATED_MODEL.modelKey) {
          return standardModelPath;
        }
        return standardProjPath;
      });

      (RNFS.exists as jest.Mock).mockResolvedValue(true);
      (RNFS.stat as jest.Mock).mockImplementation(async (path: string) => {
        if (path === standardModelPath) {
          return {size: expectedModelSize, mtime: new Date()};
        }
        return {size: expectedProjSize, mtime: new Date()};
      });
      (RNFS.hash as jest.Mock).mockImplementation(async (path: string) => {
        if (path === standardModelPath) {
          return expectedModelSha;
        }
        return expectedProjSha;
      });

      const result = await verifyModelPairFiles(
        STANDARD_CURATED_MODEL,
        mockStoreModels,
      );

      expect(result.isVerified).toBe(true);
      expect(result.modelResult.verified).toBe(true);
      expect(result.projectorResult.verified).toBe(true);
      expect(result.errors).toHaveLength(0);
    });

    it('records verified status in modelVerificationRegistry', async () => {
      jest.spyOn(modelStore, 'getModelFullPath').mockImplementation(async m => {
        if (m.id === STANDARD_CURATED_MODEL.modelKey) {
          return standardModelPath;
        }
        return standardProjPath;
      });

      (RNFS.exists as jest.Mock).mockResolvedValue(true);
      (RNFS.stat as jest.Mock).mockImplementation(async (path: string) => {
        if (path === standardModelPath) {
          return {size: expectedModelSize, mtime: new Date()};
        }
        return {size: expectedProjSize, mtime: new Date()};
      });
      (RNFS.hash as jest.Mock).mockImplementation(async (path: string) => {
        if (path === standardModelPath) {
          return expectedModelSha;
        }
        return expectedProjSha;
      });

      expect(
        modelVerificationRegistry.isPairVerified(STANDARD_CURATED_MODEL.id),
      ).toBe(false);

      const verified = await checkAndRecordPairVerification(
        STANDARD_CURATED_MODEL,
        mockStoreModels,
      );

      expect(verified).toBe(true);
      expect(
        modelVerificationRegistry.isPairVerified(STANDARD_CURATED_MODEL.id),
      ).toBe(true);
    });
  });

  describe('file verification distinct from runtime qualification', () => {
    it('alternative preview model can be file-verified while remaining runtime-preview', () => {
      expect(ALTERNATIVE_CURATED_MODEL.isPreview).toBe(true);
      expect(ALTERNATIVE_CURATED_MODEL.experimentalNotice).toBeDefined();
      expect(ALTERNATIVE_CURATED_MODEL.revision).toBe(
        'ccd7aae53bcb1997355c2f094959e72b3642ce17',
      );
    });
  });
});
