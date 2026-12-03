type LocalFile = { name: string; buffer: ArrayBuffer };
function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open("myastoriya-commercial-import", 1);
    req.onupgradeneeded = () => req.result.createObjectStore("files");
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}
export async function loadFile(key: string): Promise<LocalFile | undefined> {
  const db = await open();
  return new Promise((resolve, reject) => {
    const tx = db.transaction("files"),
      req = tx.objectStore("files").get(key);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
    tx.oncomplete = () => db.close();
  });
}
export async function saveFile(key: string, data: LocalFile) {
  const db = await open();
  return new Promise<void>((resolve, reject) => {
    const tx = db.transaction("files", "readwrite");
    const store = tx.objectStore("files");
    store.clear();
    store.put(data, key);
    tx.oncomplete = () => {
      db.close();
      resolve();
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error);
    };
  });
}
export async function fingerprint(buffer: ArrayBuffer) {
  return Array.from(
    new Uint8Array(await crypto.subtle.digest("SHA-256", buffer)).slice(0, 12),
    (v) => v.toString(16).padStart(2, "0"),
  ).join("");
}
