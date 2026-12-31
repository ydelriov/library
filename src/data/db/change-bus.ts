/**
 * Local tables whose changes the read hooks listen to: the profile, the Reader's Libros, their
 * Listas (Historia 3.2), the local copy of the Catálogo (`books` also covers `authors` and
 * `book_authors`) and the pending changes (`outbox` also covers `outbox_dead`; the sync engine
 * listens to it too).
 */
export type LocalTable = 'profiles' | 'user_books' | 'lists' | 'books' | 'outbox';

type Listener = () => void;

const listeners = new Map<LocalTable, Set<Listener>>();

/**
 * Subscribes to changes of one table. Repositories emit after every write, and the read hooks in
 * src/data/hooks read again. Returns the unsubscribe function.
 */
export function onTableChange(table: LocalTable, listener: Listener): () => void {
  let set = listeners.get(table);
  if (!set) {
    set = new Set();
    listeners.set(table, set);
  }
  set.add(listener);
  return () => {
    set.delete(listener);
  };
}

/** Tells the listeners of `table` that its rows changed. A failing listener does not stop the rest. */
export function emitTableChange(table: LocalTable): void {
  for (const listener of [...(listeners.get(table) ?? [])]) {
    try {
      listener();
    } catch {
      // A broken listener must not keep the others from refreshing.
    }
  }
}
