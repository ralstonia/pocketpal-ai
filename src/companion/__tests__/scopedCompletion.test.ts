jest.unmock('../../store');

import {runInAction} from 'mobx';
import {LlamaContext} from 'llama.rn';
import {modelStore} from '../../store';
import {chatSessionRepository} from '../../repositories/ChatSessionRepository';
import {basicModel} from '../../../jest/fixtures/models';

jest.mock('../../utils/deviceCapabilities', () => ({
  ...jest.requireActual('../../utils/deviceCapabilities'),
  getCpuCoreCount: jest.fn().mockResolvedValue(8),
  getRecommendedThreadCount: jest.fn().mockResolvedValue(6),
  checkGpuSupport: jest.fn().mockResolvedValue({isSupported: false}),
  isHighEndDevice: jest.fn().mockResolvedValue(false),
}));

jest.mock('../../services/downloads', () => ({
  DownloadCancelledError: class extends Error {},
  downloadManager: {
    isDownloading: jest.fn().mockReturnValue(false),
    startDownload: jest.fn(),
    cancelDownload: jest.fn(),
    setCallbacks: jest.fn(),
    syncWithActiveDownloads: jest.fn().mockResolvedValue(undefined),
  },
}));

jest.mock('../../services/deviceRules/rules', () => ({
  fetchRules: jest.fn().mockResolvedValue(null),
}));

function loadFakeMultimodalModel() {
  const context = {
    id: 1,
    release: jest.fn().mockResolvedValue(undefined),
    releaseMultimodal: jest.fn().mockResolvedValue(undefined),
    stopCompletion: jest.fn().mockResolvedValue(undefined),
    completion: jest.fn().mockResolvedValue({text: 'A green tea cup'}),
    isMultimodalEnabled: jest.fn().mockResolvedValue(true),
  } as unknown as LlamaContext;

  const engine = {
    completion: jest.fn(),
    stopCompletion: jest.fn().mockResolvedValue(undefined),
  };

  runInAction(() => {
    modelStore.context = context;
    modelStore.engine = engine as any;
    modelStore.activeModelId = 'test-vision-model';
    modelStore.models = [
      {...basicModel, id: 'test-vision-model', isDownloaded: true},
    ];
    modelStore.isMultimodalActive = true;
    modelStore.inferencing = false;
  });

  return context as jest.Mocked<LlamaContext>;
}

describe('ModelStore Scoped Completion Settings Precedence', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  afterEach(() => {
    runInAction(() => {
      modelStore.context = undefined;
      modelStore.activeModelId = undefined;
      modelStore.isMultimodalActive = false;
      modelStore.inferencing = false;
    });
  });

  it('scoped completionSettings overrides global completion settings on startImageCompletion', async () => {
    const context = loadFakeMultimodalModel();

    // Global settings specify n_predict=500, temperature=0.7
    jest
      .spyOn(chatSessionRepository, 'getGlobalCompletionSettings')
      .mockResolvedValueOnce({
        n_predict: 500,
        temperature: 0.7,
        top_p: 0.9,
      } as any);

    // Call startImageCompletion with scoped settings { n_predict: 64, temperature: 0.2 }
    await modelStore.startImageCompletion({
      prompt: 'Describe the scene.',
      image_path: '/path/to/frame.jpg',
      completionSettings: {
        n_predict: 64,
        temperature: 0.2,
      },
    });

    expect(context.completion).toHaveBeenCalledTimes(1);
    const passedParams = (context.completion as jest.Mock).mock.calls[0][0];

    // Scoped settings MUST take precedence
    expect(passedParams.n_predict).toBe(64);
    expect(passedParams.temperature).toBe(0.2);
    // Preserves other global settings (e.g. top_p)
    expect(passedParams.top_p).toBe(0.9);
  });

  it('omitting scoped completionSettings falls back to global repository settings', async () => {
    const context = loadFakeMultimodalModel();

    jest
      .spyOn(chatSessionRepository, 'getGlobalCompletionSettings')
      .mockResolvedValueOnce({
        n_predict: 500,
        temperature: 0.7,
        top_p: 0.9,
      } as any);

    // Call startImageCompletion without completionSettings
    await modelStore.startImageCompletion({
      prompt: 'Describe the scene.',
      image_path: '/path/to/frame.jpg',
    });

    expect(context.completion).toHaveBeenCalledTimes(1);
    const passedParams = (context.completion as jest.Mock).mock.calls[0][0];

    // Defaults to global settings
    expect(passedParams.n_predict).toBe(500);
    expect(passedParams.temperature).toBe(0.7);
    expect(passedParams.top_p).toBe(0.9);
  });
});
