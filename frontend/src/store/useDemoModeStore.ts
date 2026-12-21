import { create } from 'zustand';

const STORAGE_KEY = 'aegis_demo_mode';

function readInitialDemoMode(): boolean {
  try {
    return window.localStorage.getItem(STORAGE_KEY) === 'true';
  } catch {
    return false;
  }
}

interface DemoModeState {
  demoModeEnabled: boolean;
  setDemoModeEnabled: (enabled: boolean) => void;
}

export const useDemoModeStore = create<DemoModeState>((set) => ({
  demoModeEnabled: readInitialDemoMode(),
  setDemoModeEnabled: (enabled) => {
    try {
      window.localStorage.setItem(STORAGE_KEY, String(enabled));
    } catch {
      // ignore storage errors
    }
    set({ demoModeEnabled: enabled });
  },
}));
