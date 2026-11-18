import React from 'react';
import TestRenderer, {act} from 'react-test-renderer';
import {runInAction} from 'mobx';
import {WelcomeScreen} from '../screens/WelcomeScreen';
import {modelStore} from '../../store/ModelStore';
import {checkAndRecordPairVerification} from '../models/modelVerification';
jest.mock('../../store/ModelStore', () => ({
  modelStore: require('mobx').observable({models: []}),
}));
jest.mock('../../store/TTSStore', () => ({
  ttsStore: {
    currentVoice: {id: 'voice', engine: 'phonon', language: 'en'},
    init: jest.fn().mockResolvedValue(undefined),
    phononDownloadState: 'installed',
    phononDownloadProgress: 1,
  },
}));
jest.mock('../../services/tts', () => ({getEngine: jest.fn()}));
jest.mock('../../services/downloads', () => ({
  downloadManager: {isDownloading: () => false},
}));
jest.mock('../store/companionSettings', () => ({
  companionSettings: {
    selectedModelId: 'standard',
    isReady: true,
    textOnlyFallback: false,
  },
}));
jest.mock('../models/modelVerification', () => ({
  checkAndRecordPairVerification: jest.fn().mockResolvedValue(false),
}));
jest.mock('../models/curatedModels', () => {
  const entry = {
    id: 'standard',
    modelKey: 'main',
    projectorKey: 'projector',
    name: 'Standard',
  };
  const pal = {id: 'main', defaultProjectionModel: 'projector'};
  const downloaded = (models: any[]) =>
    models.length === 2 && models.every(m => m.isDownloaded);
  return {
    getCuratedModel: () => entry,
    getPalModelForCurated: () => pal,
    isModelPairReady: (_: any, models: any[]) => downloaded(models),
    getModelPairDownloadStatus: () => ({
      isDownloading: false,
      progressPercent: 0,
    }),
  };
});
jest.mock('../components/EyeOrb', () => ({EyeOrb: () => null}));
jest.mock('../components/SettingsSheet', () => ({SettingsSheet: () => null}));
jest.mock('../components/ModelSelectionSheet', () => ({
  ModelSelectionSheet: () => null,
}));
const flush = async () => {
  for (let i = 0; i < 15; i++) await Promise.resolve();
};
describe('Production setup verification after asynchronous model availability', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    runInAction(() => {
      modelStore.models = [];
    });
  });
  it('verifies existing files after the model store hydrates without opening a sheet', async () => {
    let tree!: TestRenderer.ReactTestRenderer;
    await act(async () => {
      tree = TestRenderer.create(<WelcomeScreen onStartSession={jest.fn()} />);
      await flush();
    });
    try {
      (checkAndRecordPairVerification as jest.Mock).mockClear();
      await act(async () => {
        runInAction(() => {
          modelStore.models = [
            {id: 'main', isDownloaded: true},
            {id: 'projector', isDownloaded: true},
          ] as any;
        });
        await flush();
      });
      expect(checkAndRecordPairVerification).toHaveBeenCalled();
    } finally {
      await act(async () => {
        tree.unmount();
        await flush();
      });
    }
  });
  it('verifies a newly completed pair when download flags change in place', async () => {
    runInAction(() => {
      modelStore.models = [
        {id: 'main', isDownloaded: false},
        {id: 'projector', isDownloaded: false},
      ] as any;
    });
    let tree!: TestRenderer.ReactTestRenderer;
    await act(async () => {
      tree = TestRenderer.create(<WelcomeScreen onStartSession={jest.fn()} />);
      await flush();
    });
    try {
      (checkAndRecordPairVerification as jest.Mock).mockClear();
      await act(async () => {
        runInAction(() => {
          modelStore.models[0].isDownloaded = true;
          modelStore.models[1].isDownloaded = true;
        });
        await flush();
      });
      expect(checkAndRecordPairVerification).toHaveBeenCalled();
    } finally {
      await act(async () => {
        tree.unmount();
        await flush();
      });
    }
  });
});
