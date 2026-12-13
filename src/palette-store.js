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
    write: (next, oldName) =>
      run('readwrite', store => {
        if (oldName && oldName !== next?.name) store.delete(oldName);
        if (next) {
          if (next.name === oldName) store.put(next, next.name);
          else store.add(next, next.name);
        }
      }),
  };
}
