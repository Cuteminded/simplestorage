export class StoreOperation<T> {
  private result!: T;
  private failure?: { reason: unknown };

  constructor(
    private readonly transaction: IDBTransaction,
    resolve: (result: T) => void,
    reject: (reason: unknown) => void
  ) {
    transaction.addEventListener("complete", () => resolve(this.result), { once: true });
    transaction.addEventListener("abort", () => {
      reject(this.failure
        ? this.failure.reason
        : transaction.error ?? new DOMException("IndexedDB transaction aborted", "AbortError"));
    }, { once: true });
  }

  finish(result: T): void {
    this.result = result;
  }

  onSuccess<R>(request: IDBRequest<R>, handle: (result: R) => void): void {
    request.addEventListener("success", () => this.run(() => handle(request.result)));
  }

  run(action: () => void): void {
    try {
      action();
    } catch (reason) {
      this.failure = { reason };
      this.transaction.abort();
    }
  }
}

export function runStoreOperation<T>(
  store: IDBObjectStore,
  action: (store: IDBObjectStore, operation: StoreOperation<T>) => void
): Promise<T> {
  return new Promise((resolve, reject) => {
    const operation = new StoreOperation<T>(store.transaction, resolve, reject);
    operation.run(() => action(store, operation));
  });
}
