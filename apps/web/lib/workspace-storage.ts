import type {
  Message,
} from "./workspace-history";

export type {
  Message,
} from "./workspace-history";

export interface Conversation {
  id: string;
  title: string;
  updated: number;
  messages: Message[];
}

export interface SavedImage {
  id: string;
  prompt: string;
  image: string;
  model: string;
  seed: number | null;
  created: number;
}

const CHAT_KEY =
  "arqivo.workspace.conversations.v1";

export function loadChats(): Conversation[] {
  try {
    const data: unknown = JSON.parse(
      localStorage.getItem(CHAT_KEY) ?? "[]"
    );

    if (!Array.isArray(data)) {
      return [];
    }

    return data
      .filter(
        (c) =>
          c &&
          typeof c.id === "string" &&
          typeof c.title === "string" &&
          typeof c.updated === "number" &&
          Array.isArray(c.messages) &&
          c.messages.every(
            (m: Message) =>
              (
                m.role === "user" ||
                m.role === "assistant"
              ) &&
              typeof m.content === "string"
          )
      )
      .slice(0, 30);
  } catch {
    return [];
  }
}

export function saveChats(
  chats: Conversation[]
) {
  localStorage.setItem(
    CHAT_KEY,
    JSON.stringify(chats.slice(0, 30))
  );
}

function openImages(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(
      "arqivo-workspace",
      1
    );

    request.onupgradeneeded = () => {
      request.result.createObjectStore(
        "images",
        {
          keyPath: "id",
        }
      );
    };

    request.onsuccess = () =>
      resolve(request.result);

    request.onerror = () =>
      reject(request.error);
  });
}

export async function loadImages():
  Promise<SavedImage[]> {
  const db = await openImages();

  try {
    return await new Promise(
      (resolve, reject) => {
        const req = db
          .transaction("images", "readonly")
          .objectStore("images")
          .getAll();

        req.onsuccess = () =>
          resolve(
            (req.result as SavedImage[])
              .sort(
                (a, b) =>
                  b.created - a.created
              )
          );

        req.onerror = () =>
          reject(req.error);
      }
    );
  } finally {
    db.close();
  }
}

export async function replaceImages(
  images: SavedImage[]
) {
  const db = await openImages();

  try {
    await new Promise<void>(
      (resolve, reject) => {
        const tx = db.transaction(
          "images",
          "readwrite"
        );

        const store =
          tx.objectStore("images");

        store.clear();

        images
          .slice(0, 12)
          .forEach((image) =>
            store.put(image)
          );

        tx.oncomplete = () => resolve();

        tx.onerror = () =>
          reject(tx.error);

        tx.onabort = () =>
          reject(tx.error);
      }
    );
  } finally {
    db.close();
  }
}