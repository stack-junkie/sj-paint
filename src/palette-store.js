// Names are keys. Renaming and replacing a palette share one transaction.
export async function paletteStore() {
  const db = await new Promise((resolve, reject) => {
    const open = indexedDB.open('sj-palette', 1);
    open.onupgradeneeded = () => open.result.createObjectStore('palettes');
    open.onsuccess = () => resolve(open.result);
    open.onerror = () => reject(open.error);
  });
  const run = (mode, action) =>
    new Promise((resolve, reject) => {
      const transaction = db.transaction('palettes', mode);
      transaction.onabort = () => reject(transaction.error);
      try {
        const request = action(transaction.objectStore('palettes'));
        transaction.oncomplete = () => resolve(request?.result);
      } catch (error) {
        transaction.abort();
        reject(error);
      }
    });
  return {
    names: () => run('readonly', store => store.getAllKeys()),
    read: name => run('readonly', store => store.get(name)),
    /**
     * Store `next` in the place of `oldName`, or only delete that one. Resolves to all names and the palette to show, which is
     * `next` or else the first one left. They come from the same transaction, so a write that fails has changed nothing.
     */
    async write(next, oldName) {
      let left;
      const names = await run('readwrite', store => {
        if (oldName && oldName !== next?.name) store.delete(oldName);
        if (!next) left = store.getAll(null, 1);
        else if (next.name === oldName) store.put(next, next.name);
        else store.add(next, next.name);
        return store.getAllKeys();
      });
      return { names, palette: next || left.result[0] };
    },
  };
}
