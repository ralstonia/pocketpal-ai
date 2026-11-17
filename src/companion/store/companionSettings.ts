import {makeAutoObservable} from 'mobx';

export class CompanionSettingsStore {
  isMuted: boolean = false;
  cooldownDurationMs: number = 3000;
  textOnlyFallback: boolean = false;

  constructor() {
    makeAutoObservable(this);
  }

  setMuted(muted: boolean) {
    this.isMuted = muted;
  }

  setCooldownDuration(ms: number) {
    this.cooldownDurationMs = ms;
  }

  setTextOnlyFallback(val: boolean) {
    this.textOnlyFallback = val;
  }
}

export const companionSettings = new CompanionSettingsStore();
