import {
  CURATED_MODELS,
  STANDARD_CURATED_MODEL,
  ALTERNATIVE_CURATED_MODEL,
  getCuratedModel,
  getCuratedModels,
  getPalModelForCurated,
  isModelPairReady,
  getModelPairDownloadStatus,
} from '../models/curatedModels';
import {
  LOOKIE_DEFAULT_MODEL,
  LOOKIE_ALTERNATIVE_MODEL,
} from '../../store/builtinPalModels';
import {Model} from '../../utils/types';

describe('CuratedModels Manifest and Pair Validation', () => {
  it('contains exactly two curated models: standard and alternative', () => {
    const models = getCuratedModels();
    expect(models).toHaveLength(2);
    expect(CURATED_MODELS).toHaveLength(2);
    expect(models.map(m => m.id)).toEqual(['standard', 'alternative']);
  });

  it('standard model manifest accurately matches SmolVLM repository and filenames', () => {
    expect(STANDARD_CURATED_MODEL.name).toBe('SmolVLM-500M-Instruct (Q8_0)');
    expect(STANDARD_CURATED_MODEL.repo).toBe(
      'ggml-org/SmolVLM-500M-Instruct-GGUF',
    );
    expect(STANDARD_CURATED_MODEL.modelFile.filename).toBe(
      'SmolVLM-500M-Instruct-Q8_0.gguf',
    );
    expect(STANDARD_CURATED_MODEL.projectorFile.filename).toBe(
      'mmproj-SmolVLM-500M-Instruct-Q8_0.gguf',
    );
    expect(STANDARD_CURATED_MODEL.license).toBe('apache-2.0');
    expect(STANDARD_CURATED_MODEL.isDefault).toBe(true);
    expect(STANDARD_CURATED_MODEL.isPreview).toBe(false);

    // No SmolVLM2 in standard model names
    expect(STANDARD_CURATED_MODEL.name).not.toContain('SmolVLM2');
    expect(STANDARD_CURATED_MODEL.repo).not.toContain('SmolVLM2');
    expect(STANDARD_CURATED_MODEL.modelKey).not.toContain('SmolVLM2');
  });

  it('alternative model manifest accurately matches SmolVLM2-Video repository and filenames', () => {
    expect(ALTERNATIVE_CURATED_MODEL.name).toBe(
      'SmolVLM2-500M-Video-Instruct (Q8_0)',
    );
    expect(ALTERNATIVE_CURATED_MODEL.repo).toBe(
      'ggml-org/SmolVLM2-500M-Video-Instruct-GGUF',
    );
    expect(ALTERNATIVE_CURATED_MODEL.modelFile.filename).toBe(
      'SmolVLM2-500M-Video-Instruct-Q8_0.gguf',
    );
    expect(ALTERNATIVE_CURATED_MODEL.projectorFile.filename).toBe(
      'mmproj-SmolVLM2-500M-Video-Instruct-Q8_0.gguf',
    );
    expect(ALTERNATIVE_CURATED_MODEL.license).toBe('apache-2.0');
    expect(ALTERNATIVE_CURATED_MODEL.isDefault).toBe(false);
    expect(ALTERNATIVE_CURATED_MODEL.isPreview).toBe(true);
  });

  it('distinct non-overlapping model and projector keys', () => {
    expect(STANDARD_CURATED_MODEL.modelKey).not.toEqual(
      ALTERNATIVE_CURATED_MODEL.modelKey,
    );
    expect(STANDARD_CURATED_MODEL.projectorKey).not.toEqual(
      ALTERNATIVE_CURATED_MODEL.projectorKey,
    );
    expect(STANDARD_CURATED_MODEL.modelFile.sha256).not.toEqual(
      ALTERNATIVE_CURATED_MODEL.modelFile.sha256,
    );
  });

  it('never swaps projector between models in builtin definitions', () => {
    // Standard model must only point to standard projector
    expect(LOOKIE_DEFAULT_MODEL.defaultProjectionModel).toBe(
      STANDARD_CURATED_MODEL.projectorKey,
    );
    expect(LOOKIE_DEFAULT_MODEL.compatibleProjectionModels).toContain(
      STANDARD_CURATED_MODEL.projectorKey,
    );
    expect(LOOKIE_DEFAULT_MODEL.compatibleProjectionModels).not.toContain(
      ALTERNATIVE_CURATED_MODEL.projectorKey,
    );

    // Alternative model must only point to alternative projector
    expect(LOOKIE_ALTERNATIVE_MODEL.defaultProjectionModel).toBe(
      ALTERNATIVE_CURATED_MODEL.projectorKey,
    );
    expect(LOOKIE_ALTERNATIVE_MODEL.compatibleProjectionModels).toContain(
      ALTERNATIVE_CURATED_MODEL.projectorKey,
    );
    expect(LOOKIE_ALTERNATIVE_MODEL.compatibleProjectionModels).not.toContain(
      STANDARD_CURATED_MODEL.projectorKey,
    );
  });

  it('maps curated id to corresponding pal model correctly', () => {
    expect(getPalModelForCurated('standard').id).toBe(LOOKIE_DEFAULT_MODEL.id);
    expect(getPalModelForCurated('alternative').id).toBe(
      LOOKIE_ALTERNATIVE_MODEL.id,
    );
    expect(getCuratedModel('standard').id).toBe('standard');
    expect(getCuratedModel('alternative').id).toBe('alternative');
  });

  describe('isModelPairReady', () => {
    it('returns false when models list is empty', () => {
      expect(isModelPairReady(STANDARD_CURATED_MODEL, [])).toBe(false);
    });

    it('returns false when only the main model is downloaded', () => {
      const mockStoreModels = [
        {
          id: STANDARD_CURATED_MODEL.modelKey,
          isDownloaded: true,
        } as Model,
        {
          id: STANDARD_CURATED_MODEL.projectorKey,
          isDownloaded: false,
        } as Model,
      ];
      expect(isModelPairReady(STANDARD_CURATED_MODEL, mockStoreModels)).toBe(
        false,
      );
    });

    it('returns false when only the projector is downloaded', () => {
      const mockStoreModels = [
        {
          id: STANDARD_CURATED_MODEL.modelKey,
          isDownloaded: false,
        } as Model,
        {
          id: STANDARD_CURATED_MODEL.projectorKey,
          isDownloaded: true,
        } as Model,
      ];
      expect(isModelPairReady(STANDARD_CURATED_MODEL, mockStoreModels)).toBe(
        false,
      );
    });

    it('returns true when both model and matching projector are downloaded', () => {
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
      expect(isModelPairReady(STANDARD_CURATED_MODEL, mockStoreModels)).toBe(
        true,
      );
    });

    it('cross-model projector presence does not satisfy readiness', () => {
      // Standard model with alternative projector
      const mockStoreModels = [
        {
          id: STANDARD_CURATED_MODEL.modelKey,
          isDownloaded: true,
        } as Model,
        {
          id: ALTERNATIVE_CURATED_MODEL.projectorKey,
          isDownloaded: true,
        } as Model,
      ];
      expect(isModelPairReady(STANDARD_CURATED_MODEL, mockStoreModels)).toBe(
        false,
      );
    });
  });

  describe('getModelPairDownloadStatus', () => {
    it('reports ready with 100% when pair is downloaded', () => {
      const mockStoreModels = [
        {
          id: STANDARD_CURATED_MODEL.modelKey,
          isDownloaded: true,
          progress: 100,
        } as Model,
        {
          id: STANDARD_CURATED_MODEL.projectorKey,
          isDownloaded: true,
          progress: 100,
        } as Model,
      ];
      const status = getModelPairDownloadStatus(
        STANDARD_CURATED_MODEL,
        mockStoreModels,
      );
      expect(status.isReady).toBe(true);
      expect(status.isDownloading).toBe(false);
      expect(status.progressPercent).toBe(100);
    });

    it('reports partial progress correctly weighted by file size', () => {
      const mockStoreModels = [
        {
          id: STANDARD_CURATED_MODEL.modelKey,
          isDownloaded: false,
          progress: 50,
        } as Model,
        {
          id: STANDARD_CURATED_MODEL.projectorKey,
          isDownloaded: false,
          progress: 0,
        } as Model,
      ];
      const status = getModelPairDownloadStatus(
        STANDARD_CURATED_MODEL,
        mockStoreModels,
      );
      expect(status.isReady).toBe(false);
      expect(status.isDownloading).toBe(true);
      expect(status.progressPercent).toBeGreaterThan(0);
      expect(status.progressPercent).toBeLessThan(50);
    });
  });
});
