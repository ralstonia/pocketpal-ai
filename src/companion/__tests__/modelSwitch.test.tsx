import React from 'react';
import TestRenderer, {act} from 'react-test-renderer';
import {LiveSessionScreen} from '../screens/LiveSessionScreen';
import {SettingsSheet} from '../components/SettingsSheet';
import {ModelSelectionSheet} from '../components/ModelSelectionSheet';

const mockCapture = jest.fn();
const mockInit = jest.fn();

jest.mock('../../store/ModelStore', () => ({
  modelStore: {
    models: [{id: 'proj-standard'}, {id: 'proj-alternative'}],
    getModelFullPath: jest.fn().mockResolvedValue('/model/projector.gguf'),
    initContext: (...args: any[]) => mockInit(...args),
  },
}));
jest.mock('../store/companionSettings', () => ({
  companionSettings: {
    selectedModelId: 'standard',
    personality: 'calm',
    activeFocus: '',
    cooldownDurationMs: 3000,
    isMuted: false,
    setSelectedModelId: jest.fn(),
    resetSessionFocus: jest.fn(),
  },
}));
jest.mock('../models/curatedModels', () => ({
  getPalModelForCurated: (id: string) => ({
    id,
    defaultProjectionModel: 'proj-' + id,
  }),
  getCuratedModel: (id: string) => ({
    id,
    displayName:
      id === 'standard'
        ? 'Standard · SmolVLM-500M'
        : 'Alternative · SmolVLM2-500M (Preview)',
  }),
}));
jest.mock('../adapters/LiveSessionAdapters', () => ({
  createProductionVisionAdapter: () => ({
    captureFrame: () => mockCapture(),
    generateDescription: jest.fn().mockResolvedValue('A cup.'),
    abortGeneration: jest.fn().mockResolvedValue(undefined),
  }),
  createProductionSpeechAdapter: () => ({
    speak: jest.fn().mockResolvedValue(undefined),
    stop: jest.fn().mockResolvedValue(undefined),
    isSpeaking: () => false,
  }),
  determineInitialSessionState: () => ({startPaused: false}),
}));
jest.mock('react-native-vision-camera', () => ({
  Camera: () => null,
  useCameraDevice: () => ({id: 'back'}),
}));
jest.mock('../components/EyeOrb', () => ({EyeOrb: () => null}));
jest.mock('../components/SettingsSheet', () => ({SettingsSheet: () => null}));
jest.mock('../components/TranscriptSheet', () => ({
  TranscriptSheet: () => null,
}));
jest.mock('../components/ModelSelectionSheet', () => ({
  ModelSelectionSheet: () => null,
}));

const flush = async () => {
  for (let i = 0; i < 20; i++) await Promise.resolve();
};
describe('Independent production screen model switching', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    jest.clearAllMocks();
    mockInit.mockReset();
    mockInit.mockResolvedValue({});
    mockCapture.mockResolvedValue({
      filePath: '/tmp/f.jpg',
      base64: 'image',
      width: 512,
      height: 384,
    });
  });
  afterEach(() => jest.useRealTimers());
  async function mount() {
    let tree!: TestRenderer.ReactTestRenderer;
    await act(async () => {
      tree = TestRenderer.create(
        <LiveSessionScreen onEndSession={jest.fn()} />,
      );
      await flush();
    });
    return tree;
  }
  async function openModelSheet(tree: TestRenderer.ReactTestRenderer) {
    await act(async () => {
      const button = tree.root.findAll(
        n =>
          n.props.accessibilityLabel === 'Open settings' &&
          typeof n.props.onPress === 'function',
      )[0];
      await button.props.onPress();
      await flush();
    });
    await act(async () => {
      tree.root.findByType(SettingsSheet).props.onOpenModelSheet();
      await flush();
    });
    expect(tree.root.findByType(ModelSelectionSheet).props.visible).toBe(true);
  }
  it('cannot Resume and capture after closing the model sheet while a load is pending', async () => {
    const tree = await mount();
    await openModelSheet(tree);
    let resolve!: (v: any) => void;
    const pending = new Promise(r => {
      resolve = r;
    });
    mockInit.mockImplementationOnce(() => pending);
    let switching!: Promise<void>;
    try {
      await act(async () => {
        switching = tree.root
          .findByType(ModelSelectionSheet)
          .props.onSelectModel('alternative');
        await flush();
      });
      expect(mockInit).toHaveBeenCalledTimes(2);
      await act(async () => {
        tree.root.findByType(ModelSelectionSheet).props.onClose();
        await flush();
      });
      mockCapture.mockClear();
      const resume = tree.root.findAll(
        n =>
          n.props.accessibilityLabel === 'Resume session' &&
          typeof n.props.onPress === 'function',
      )[0];
      await act(async () => {
        resume.props.onPress();
        await flush();
      });
      expect(mockCapture).not.toHaveBeenCalled();
    } finally {
      await act(async () => {
        resolve({});
        await switching;
        tree.unmount();
        await flush();
      });
    }
  });
  it('reloads the previously working model when native replacement initialization fails', async () => {
    const tree = await mount();
    await openModelSheet(tree);
    mockInit.mockRejectedValueOnce(
      new Error('Native replacement failed after old context released'),
    );
    try {
      await act(async () => {
        await tree.root
          .findByType(ModelSelectionSheet)
          .props.onSelectModel('alternative');
        await flush();
      });
      // Initial Standard + failed Alternative + recovery Standard.
      expect(mockInit).toHaveBeenCalledTimes(3);
      expect(mockInit.mock.calls[2][0].id).toBe('standard');
    } finally {
      await act(async () => {
        tree.unmount();
        await flush();
      });
    }
  });
});
