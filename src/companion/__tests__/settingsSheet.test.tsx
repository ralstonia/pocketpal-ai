import React from 'react';
import TestRenderer, {act} from 'react-test-renderer';
import {runInAction} from 'mobx';
import {SettingsSheet} from '../components/SettingsSheet';
import {companionSettings} from '../store/companionSettings';

jest.mock('@react-native-async-storage/async-storage', () => {
  const map = new Map<string, string>();
  return {
    getItem: jest.fn(async (k: string) => map.get(k) ?? null),
    setItem: jest.fn(async (k: string, v: string) => {
      map.set(k, v);
    }),
    clear: jest.fn(async () => map.clear()),
  };
});

describe('SettingsSheet Preset Editing & Focus Independence', () => {
  beforeEach(async () => {
    runInAction(() => {
      companionSettings.resetSessionFocus();
      companionSettings.savedPresets = [];
    });
  });

  it('renders presets with an Edit action and allows editing without mutating active focus', async () => {
    // Setup existing preset
    companionSettings.setActiveFocus('Current session focus');
    companionSettings.savePreset('Architecture', 'Focus on building shapes');
    const presetId = companionSettings.savedPresets[0].id;

    let tree!: TestRenderer.ReactTestRenderer;
    await act(async () => {
      tree = TestRenderer.create(
        <SettingsSheet visible={true} onClose={jest.fn()} />,
      );
    });

    // Verify Edit button exists
    const editBtn = tree.root.findAll(
      n =>
        n.props.accessibilityLabel === 'Edit preset Architecture' &&
        typeof n.props.onPress === 'function',
    )[0];
    expect(editBtn).toBeDefined();

    // Tap Edit
    await act(async () => {
      editBtn.props.onPress();
    });

    // Form inputs for editing are rendered
    const nameInput = tree.root.findByProps({
      accessibilityLabel: 'Edit preset name input',
    });
    const textInput = tree.root.findByProps({
      accessibilityLabel: 'Edit preset focus text input',
    });

    expect(nameInput.props.value).toBe('Architecture');
    expect(textInput.props.value).toBe('Focus on building shapes');

    // Change name and text
    await act(async () => {
      nameInput.props.onChangeText('Architecture & Windows');
      textInput.props.onChangeText('Focus on windows, doors, and facades');
    });

    // Save changes
    const saveBtn = tree.root.findByProps({
      accessibilityLabel: 'Save preset changes',
    });
    await act(async () => {
      saveBtn.props.onPress();
    });

    // Preset in store was updated
    const updated = companionSettings.savedPresets.find(p => p.id === presetId);
    expect(updated?.name).toBe('Architecture & Windows');
    expect(updated?.text).toBe('Focus on windows, doors, and facades');

    // CRITICAL: activeFocus remains unchanged
    expect(companionSettings.activeFocus).toBe('Current session focus');
  });

  it('canceling preset edit does not modify preset or active focus', async () => {
    companionSettings.setActiveFocus('Active focus');
    companionSettings.savePreset('Nature', 'Focus on trees');

    let tree!: TestRenderer.ReactTestRenderer;
    await act(async () => {
      tree = TestRenderer.create(
        <SettingsSheet visible={true} onClose={jest.fn()} />,
      );
    });

    const editBtn = tree.root.findAll(
      n =>
        n.props.accessibilityLabel === 'Edit preset Nature' &&
        typeof n.props.onPress === 'function',
    )[0];

    await act(async () => {
      editBtn.props.onPress();
    });

    const nameInput = tree.root.findByProps({
      accessibilityLabel: 'Edit preset name input',
    });
    await act(async () => {
      nameInput.props.onChangeText('Changed Name');
    });

    const cancelBtn = tree.root.findByProps({
      accessibilityLabel: 'Cancel editing preset',
    });
    await act(async () => {
      cancelBtn.props.onPress();
    });

    // Original preset name is unchanged
    expect(companionSettings.savedPresets[0].name).toBe('Nature');
    expect(companionSettings.activeFocus).toBe('Active focus');
  });
});
