type LockTask = (lock: object | null) => Promise<unknown> | undefined

/** Browser locks for tests, shared by every simulated window. */
export class FakeLocks {
  readonly #taken = new Map<string, object>()

  async request(name: string, _options: object, task: LockTask): Promise<void> {
    await Promise.resolve()

    if (this.isDenied) {
      throw new DOMException('Locks are not allowed', 'SecurityError')
    }

    if (this.#taken.has(name)) {
      await task(null)

      return
    }

    const lock = {}

    this.#taken.set(name, lock)
    await task(lock)

    if (this.#taken.get(name) === lock) {
      this.#taken.delete(name)
    }
  }

  /** The browser refuses every lock from now on, or gives them again. */
  isDenied = false

  get count(): number {
    return this.#taken.size
  }

  /** The browser frees the locks of a window that crashed. */
  crash(id: string): void {
    for (const name of this.#taken.keys()) {
      if (name.endsWith(id)) {
        this.#taken.delete(name)
      }
    }
  }
}
