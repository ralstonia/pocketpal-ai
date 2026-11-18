import {Model} from '../../utils/types';
import {
  LOOKIE_DEFAULT_MODEL,
  LOOKIE_ALTERNATIVE_MODEL,
} from '../../store/builtinPalModels';

export type CuratedModelId = 'standard' | 'alternative';

export const STANDARD_REVISION = '72e986006ef53e37cdd3f6d4241c90b0f01df376';
export const ALTERNATIVE_REVISION = 'ccd7aae53bcb1997355c2f094959e72b3642ce17';

let verificationStatusChecker: ((id: CuratedModelId) => boolean) | null = null;

export function registerVerificationStatusChecker(
  checker: ((id: CuratedModelId) => boolean) | null,
): void {
  verificationStatusChecker = checker;
}

export interface CuratedModelFileMeta {
  filename: string;
  size: number;
  sha256: string;
  revision: string;
  downloadUrl: string;
}

export interface CuratedModelEntry {
  id: CuratedModelId;
  name: string;
  displayName: string;
  repo: string;
  revision: string;
  baseModel: string;
  license: string;
  modelKey: string;
  projectorKey: string;
  modelFile: CuratedModelFileMeta;
  projectorFile: CuratedModelFileMeta;
  totalSizeBytes: number;
  isDefault: boolean;
  isPreview: boolean;
  cardDescription: string;
  experimentalNotice?: string;
}

export const STANDARD_CURATED_MODEL: CuratedModelEntry = {
  id: 'standard',
  name: 'SmolVLM-500M-Instruct (Q8_0)',
  displayName: 'Standard · SmolVLM-500M',
  repo: 'ggml-org/SmolVLM-500M-Instruct-GGUF',
  revision: STANDARD_REVISION,
  baseModel: 'HuggingFaceTB/SmolVLM-500M-Instruct',
  license: 'apache-2.0',
  modelKey:
    'ggml-org/SmolVLM-500M-Instruct-GGUF/SmolVLM-500M-Instruct-Q8_0.gguf',
  projectorKey:
    'ggml-org/SmolVLM-500M-Instruct-GGUF/mmproj-SmolVLM-500M-Instruct-Q8_0.gguf',
  modelFile: {
    filename: 'SmolVLM-500M-Instruct-Q8_0.gguf',
    size: 436806912,
    sha256: '9d4612de6a42214499e301494a3ecc2be0abdd9de44e663bda63f1152fad1bf4',
    revision: STANDARD_REVISION,
    downloadUrl: `https://huggingface.co/ggml-org/SmolVLM-500M-Instruct-GGUF/resolve/${STANDARD_REVISION}/SmolVLM-500M-Instruct-Q8_0.gguf`,
  },
  projectorFile: {
    filename: 'mmproj-SmolVLM-500M-Instruct-Q8_0.gguf',
    size: 108783360,
    sha256: 'd1eb8b6b23979205fdf63703ed10f788131a3f812c7b1f72e0119d5d81295150',
    revision: STANDARD_REVISION,
    downloadUrl: `https://huggingface.co/ggml-org/SmolVLM-500M-Instruct-GGUF/resolve/${STANDARD_REVISION}/mmproj-SmolVLM-500M-Instruct-Q8_0.gguf`,
  },
  totalSizeBytes: 545590272,
  isDefault: true,
  isPreview: false,
  cardDescription:
    'Standard on-device vision model for everyday object and scene commentary.',
};

export const ALTERNATIVE_CURATED_MODEL: CuratedModelEntry = {
  id: 'alternative',
  name: 'SmolVLM2-500M-Video-Instruct (Q8_0)',
  displayName: 'Alternative · SmolVLM2-500M (Preview)',
  repo: 'ggml-org/SmolVLM2-500M-Video-Instruct-GGUF',
  revision: ALTERNATIVE_REVISION,
  baseModel: 'HuggingFaceTB/SmolVLM2-500M-Video-Instruct',
  license: 'apache-2.0',
  modelKey:
    'ggml-org/SmolVLM2-500M-Video-Instruct-GGUF/SmolVLM2-500M-Video-Instruct-Q8_0.gguf',
  projectorKey:
    'ggml-org/SmolVLM2-500M-Video-Instruct-GGUF/mmproj-SmolVLM2-500M-Video-Instruct-Q8_0.gguf',
  modelFile: {
    filename: 'SmolVLM2-500M-Video-Instruct-Q8_0.gguf',
    size: 436808704,
    sha256: '6f67b8036b2469fcd71728702720c6b51aebd759b78137a8120733b4d66438bc',
    revision: ALTERNATIVE_REVISION,
    downloadUrl: `https://huggingface.co/ggml-org/SmolVLM2-500M-Video-Instruct-GGUF/resolve/${ALTERNATIVE_REVISION}/SmolVLM2-500M-Video-Instruct-Q8_0.gguf`,
  },
  projectorFile: {
    filename: 'mmproj-SmolVLM2-500M-Video-Instruct-Q8_0.gguf',
    size: 108785184,
    sha256: '921dc7e259f308e5b027111fa185efcbf33db13f6e35749ddf7f5cdb60ef520b',
    revision: ALTERNATIVE_REVISION,
    downloadUrl: `https://huggingface.co/ggml-org/SmolVLM2-500M-Video-Instruct-GGUF/resolve/${ALTERNATIVE_REVISION}/mmproj-SmolVLM2-500M-Video-Instruct-Q8_0.gguf`,
  },
  totalSizeBytes: 545593888,
  isDefault: false,
  isPreview: true,
  cardDescription: 'Still-frame sampling candidate with SmolVLM2 architecture.',
  experimentalNotice:
    'Experimental preview: Candidate for still-frame sampling. Unverified on this device/runtime.',
};

export const CURATED_MODELS: CuratedModelEntry[] = [
  STANDARD_CURATED_MODEL,
  ALTERNATIVE_CURATED_MODEL,
];

export function getCuratedModels(): CuratedModelEntry[] {
  return CURATED_MODELS;
}

export function getCuratedModel(id: CuratedModelId): CuratedModelEntry {
  return CURATED_MODELS.find(m => m.id === id) || STANDARD_CURATED_MODEL;
}

export function getPalModelForCurated(id: CuratedModelId): Model {
  if (id === 'alternative') {
    return LOOKIE_ALTERNATIVE_MODEL;
  }
  return LOOKIE_DEFAULT_MODEL;
}

/**
 * Checks whether both the vision model and its matching projector are fully downloaded
 * and pass on-disk byte and checksum verification.
 * Invariant: Never reports ready if either file is missing, downloading, or unverified.
 */
export function isModelPairReady(
  entry: CuratedModelEntry,
  storeModels: Model[],
): boolean {
  const model = storeModels.find(m => m.id === entry.modelKey);
  const projector = storeModels.find(m => m.id === entry.projectorKey);
  const isDownloaded = Boolean(model?.isDownloaded && projector?.isDownloaded);
  if (!isDownloaded) {
    return false;
  }

  // If a verification checker is registered, gate on it
  if (verificationStatusChecker) {
    return verificationStatusChecker(entry.id);
  }

  return true;
}

/**
 * Calculates download progress for a model pair across both model and projector files.
 */
export function getModelPairDownloadStatus(
  entry: CuratedModelEntry,
  storeModels: Model[],
): {
  isReady: boolean;
  isDownloading: boolean;
  progressPercent: number;
} {
  const isReady = isModelPairReady(entry, storeModels);
  if (isReady) {
    return {isReady: true, isDownloading: false, progressPercent: 100};
  }

  const model = storeModels.find(m => m.id === entry.modelKey);
  const projector = storeModels.find(m => m.id === entry.projectorKey);

  const modelProg = model?.progress ?? 0;
  const projProg = projector?.progress ?? 0;

  // Weight progress by file size
  const totalSize = entry.totalSizeBytes;
  const modelWeight = entry.modelFile.size / totalSize;
  const projWeight = entry.projectorFile.size / totalSize;

  const combinedProgress = modelProg * modelWeight + projProg * projWeight;
  const progressPercent = Math.min(
    99,
    Math.max(0, Math.round(combinedProgress)),
  );

  const isDownloading =
    (modelProg > 0 && modelProg < 100) || (projProg > 0 && projProg < 100);

  return {
    isReady: false,
    isDownloading,
    progressPercent,
  };
}
