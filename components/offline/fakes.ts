/** Stand-ins for the browser's Cache Storage, for unit tests only: paths in, responses out. */
export function fakeCache() {
  const store = new Map<string, Response>();
  const path = (r: RequestInfo | URL) =>
    new URL(
      typeof r === "string" ? r : r instanceof URL ? r.href : r.url,
      "http://localhost",
    ).pathname;
  return {
    store,
    async match(r: RequestInfo | URL) {
      return store.get(path(r))?.clone();
    },
    async put(r: RequestInfo | URL, res: Response) {
      store.set(path(r), res);
    },
    async delete(r: RequestInfo | URL) {
      return store.delete(path(r));
    },
    async keys() {
      return [...store.keys()].map(
        (p) => ({ url: `http://localhost${p}` }) as Request,
      );
    },
  };
}

export function fakeCaches() {
  const all = new Map<string, ReturnType<typeof fakeCache>>();
  return {
    async open(name: string) {
      const cache = all.get(name) ?? fakeCache();
      all.set(name, cache);
      return cache;
    },
    keys: async () => [...all.keys()],
    delete: async (name: string) => all.delete(name),
  };
}
