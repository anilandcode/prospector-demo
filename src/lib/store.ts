import { RunDetails } from '@/types';

type RunStore = Map<string, RunDetails>;

const globalForStore = globalThis as unknown as {
  prospectorStore?: RunStore;
};

export const store = globalForStore.prospectorStore ?? new Map<string, RunDetails>();

if (process.env.NODE_ENV !== 'production') {
  globalForStore.prospectorStore = store;
}
