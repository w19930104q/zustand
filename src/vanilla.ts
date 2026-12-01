type Listener = (state: any, prevState: any) => void

type SetStateInternal<T> = {
  _(
    partial: T | Partial<T> | { _(state: T): T | Partial<T> }['_'],
    replace?: false,
  ): void
  _(state: T | { _(state: T): T }['_'], replace: true): void
}['_']

export interface StoreApi<T> {
  setState: SetStateInternal<T>
  getState: () => T
  getInitialState: () => T
  subscribe: (listener: (state: T, prevState: T) => void) => () => void
  getSnapshot: () => { state: T; version: number }
  subscribeWithSelector: {
    (
      selector: (state: T) => any,
      listener: (selected: any, previous: any) => void,
      options?: {
        equalityFn?: (a: any, b: any) => boolean
        fireImmediately?: boolean
      },
    ): () => void
  }
}

export type ExtractState<S> = S extends { getState: () => infer T } ? T : never

type Get<T, K, F> = K extends keyof T ? T[K] : F

export type Mutate<S, Ms> = number extends Ms['length' & keyof Ms]
  ? S
  : Ms extends []
    ? S
    : Ms extends [[infer Mi, infer Ma], ...infer Mrs]
      ? Mutate<StoreMutators<S, Ma>[Mi & StoreMutatorIdentifier], Mrs>
      : never

export type StateCreator<
  T,
  Mis extends [StoreMutatorIdentifier, unknown][] = [],
  Mos extends [StoreMutatorIdentifier, unknown][] = [],
  U = T,
> = ((
  setState: Get<Mutate<StoreApi<T>, Mis>, 'setState', never>,
  getState: Get<Mutate<StoreApi<T>, Mis>, 'getState', never>,
  store: Mutate<StoreApi<T>, Mis>,
) => U) & { $$storeMutators?: Mos }

// eslint-disable-next-line @typescript-eslint/no-unused-vars, @typescript-eslint/no-empty-object-type
export interface StoreMutators<S, A> {}
export type StoreMutatorIdentifier = keyof StoreMutators<unknown, unknown>

type CreateStore = {
  <T, Mos extends [StoreMutatorIdentifier, unknown][] = []>(
    initializer: StateCreator<T, [], Mos>,
  ): Mutate<StoreApi<T>, Mos>

  <T>(): <Mos extends [StoreMutatorIdentifier, unknown][] = []>(
    initializer: StateCreator<T, [], Mos>,
  ) => Mutate<StoreApi<T>, Mos>
}

type CreateStoreImpl = <
  T,
  Mos extends [StoreMutatorIdentifier, unknown][] = [],
>(
  initializer: StateCreator<T, [], Mos>,
) => Mutate<StoreApi<T>, Mos>

type SelectorEntry = {
  selector: (state: any) => any
  listener: (selected: any, previous: any) => void
  equalityFn: (a: any, b: any) => boolean
  currentSlice: any
}

const createStoreImpl: CreateStoreImpl = (createState) => {
  type TState = ReturnType<typeof createState>
  type Listener = (state: TState, prevState: TState) => void
  let state: TState
  let version = 0
  const listeners: Set<Listener> = new Set()
  const selectorListeners: Set<SelectorEntry> = new Set()

  const setState: StoreApi<TState>['setState'] = (partial, replace) => {
    // TODO: Remove type assertion once https://github.com/microsoft/TypeScript/issues/37663 is resolved
    // https://github.com/microsoft/TypeScript/issues/37663#issuecomment-759728342
    const nextState =
      typeof partial === 'function'
        ? (partial as (state: TState) => TState)(state)
        : partial
    if (!Object.is(nextState, state)) {
      const previousState = state
      state =
        (replace ?? (typeof nextState !== 'object' || nextState === null))
          ? (nextState as TState)
          : Object.assign({}, state, nextState)
      version++
      listeners.forEach((listener) => listener(state, previousState))
      selectorListeners.forEach((entry) => {
        const nextSlice = entry.selector(state)
        if (!entry.equalityFn(entry.currentSlice, nextSlice)) {
          const previousSlice = entry.currentSlice
          entry.currentSlice = nextSlice
          entry.listener(nextSlice, previousSlice)
        }
      })
    }
  }

  const getState: StoreApi<TState>['getState'] = () => state

  const getInitialState: StoreApi<TState>['getInitialState'] = () =>
    initialState

  const getSnapshot: StoreApi<TState>['getSnapshot'] = () => ({
    state,
    version,
  })

  const subscribe: StoreApi<TState>['subscribe'] = (listener) => {
    listeners.add(listener)
    // Unsubscribe
    return () => listeners.delete(listener)
  }

  const subscribeWithSelector: StoreApi<TState>['subscribeWithSelector'] = (
    selector,
    listener,
    options,
  ) => {
    const equalityFn = options?.equalityFn || Object.is
    const entry: SelectorEntry = {
      selector,
      listener,
      equalityFn,
      currentSlice: selector(state),
    }
    selectorListeners.add(entry)
    if (options?.fireImmediately) {
      listener(entry.currentSlice, entry.currentSlice)
    }
    return () => {
      selectorListeners.delete(entry)
    }
  }

  const api = {
    setState,
    getState,
    getInitialState,
    subscribe,
    getSnapshot,
    subscribeWithSelector,
  }
  const initialState = (state = createState(setState, getState, api))
  return api as any
}

export const createStore = ((createState) =>
  createState ? createStoreImpl(createState) : createStoreImpl) as CreateStore
