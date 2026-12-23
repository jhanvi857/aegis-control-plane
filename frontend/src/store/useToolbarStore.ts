import { create } from 'zustand';

export type TimeRangeOption = '5m' | '15m' | '1h' | '6h';

interface ToolbarState {
  isPaused: boolean;
  setIsPaused: (paused: boolean) => void;
  togglePaused: () => void;

  timeRange: TimeRangeOption;
  setTimeRange: (range: TimeRangeOption) => void;

  filterEnv: string;
  setFilterEnv: (env: string) => void;
  filterNamespace: string;
  setFilterNamespace: (ns: string) => void;
  filterType: string;
  setFilterType: (type: string) => void;

  zoomOutTick: number;
  triggerZoomOut: () => void;
}

export const useToolbarStore = create<ToolbarState>((set) => ({
  isPaused: false,
  setIsPaused: (isPaused) => set({ isPaused }),
  togglePaused: () => set((state) => ({ isPaused: !state.isPaused })),

  timeRange: '15m',
  setTimeRange: (timeRange) => set({ timeRange }),

  filterEnv: 'ALL',
  setFilterEnv: (filterEnv) => set({ filterEnv }),
  filterNamespace: 'ALL',
  setFilterNamespace: (filterNamespace) => set({ filterNamespace }),
  filterType: 'ALL',
  setFilterType: (filterType) => set({ filterType }),

  zoomOutTick: 0,
  triggerZoomOut: () => set((state) => ({ zoomOutTick: state.zoomOutTick + 1 })),
}));
