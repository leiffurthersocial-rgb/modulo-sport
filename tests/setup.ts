// Node has no localStorage; zustand persist and the Shootout best score need one.
const store = new Map<string, string>();
const storage: Storage = {
  getItem: (k: string) => store.get(k) ?? null,
  setItem: (k: string, v: string) => void store.set(k, String(v)),
  removeItem: (k: string) => void store.delete(k),
  clear: () => store.clear(),
  key: (i: number) => [...store.keys()][i] ?? null,
  get length() {
    return store.size;
  },
};
// Node 22+ defines its own (file-backed) localStorage accessor; replace it outright.
Object.defineProperty(globalThis, "localStorage", { value: storage, configurable: true, writable: true });
