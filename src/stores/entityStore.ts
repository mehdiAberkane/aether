import { useCallback, useMemo, useRef, useSyncExternalStore } from "react";
import type { HaEntity } from "../types/ha";

type Listener = () => void;

export interface EntityStore {
  getSnapshot: () => Record<string, HaEntity>;
  getEntity: (entityId: string) => HaEntity | undefined;
  setAll: (nextEntities: Record<string, HaEntity>) => void;
  upsertEntity: (entity: HaEntity) => void;
  removeEntity: (entityId: string) => void;
  patchEntity: (
    entityId: string,
    updater: (current: HaEntity) => HaEntity,
  ) => void;
  patchEntities: (
    entityIds: string[],
    updater: (current: HaEntity) => HaEntity,
  ) => void;
  clear: () => void;
  subscribeAll: (listener: Listener) => () => void;
  subscribeEntity: (entityId: string, listener: Listener) => () => void;
  subscribeEntities: (entityIds: string[], listener: Listener) => () => void;
}

export function createEntityStore(
  initial: Record<string, HaEntity> = {},
): EntityStore {
  let state: Record<string, HaEntity> = { ...initial };
  const globalListeners = new Set<Listener>();
  const entityListeners = new Map<string, Set<Listener>>();

  function notifyEntity(entityId: string) {
    const listeners = entityListeners.get(entityId);
    if (!listeners) return;
    for (const listener of listeners) {
      listener();
    }
  }

  function notifyGlobal() {
    for (const listener of globalListeners) {
      listener();
    }
  }

  function getSnapshot(): Record<string, HaEntity> {
    return state;
  }

  function getEntity(entityId: string): HaEntity | undefined {
    return state[entityId];
  }

  function setAll(nextEntities: Record<string, HaEntity>) {
    const prev = state;
    state = { ...nextEntities };

    const changedIds = new Set<string>();
    for (const id of Object.keys(prev)) {
      if (prev[id] !== state[id]) {
        changedIds.add(id);
      }
    }
    for (const id of Object.keys(state)) {
      if (prev[id] !== state[id]) {
        changedIds.add(id);
      }
    }

    if (changedIds.size === 0 && Object.keys(prev).length === Object.keys(state).length) {
      return;
    }

    for (const id of changedIds) {
      notifyEntity(id);
    }
    notifyGlobal();
  }

  function upsertEntity(entity: HaEntity) {
    if (state[entity.entity_id] === entity) {
      return;
    }
    state = {
      ...state,
      [entity.entity_id]: entity,
    };
    notifyEntity(entity.entity_id);
    notifyGlobal();
  }

  function removeEntity(entityId: string) {
    if (!(entityId in state)) {
      return;
    }
    const next = { ...state };
    delete next[entityId];
    state = next;
    notifyEntity(entityId);
    notifyGlobal();
  }

  function patchEntity(
    entityId: string,
    updater: (current: HaEntity) => HaEntity,
  ) {
    const current = state[entityId];
    if (!current) return;
    const next = updater(current);
    if (next === current) return;
    state = {
      ...state,
      [entityId]: next,
    };
    notifyEntity(entityId);
    notifyGlobal();
  }

  function patchEntities(
    entityIds: string[],
    updater: (current: HaEntity) => HaEntity,
  ) {
    let nextState: Record<string, HaEntity> | null = null;
    const changedIds: string[] = [];

    for (const entityId of entityIds) {
      const current = (nextState ?? state)[entityId];
      if (!current) continue;
      const updated = updater(current);
      if (updated === current) continue;
      if (!nextState) {
        nextState = { ...state };
      }
      nextState[entityId] = updated;
      changedIds.push(entityId);
    }

    if (!nextState) return;
    state = nextState;

    for (const id of changedIds) {
      notifyEntity(id);
    }
    notifyGlobal();
  }

  function clear() {
    if (Object.keys(state).length === 0) return;
    setAll({});
  }

  function subscribeAll(listener: Listener): () => void {
    globalListeners.add(listener);
    return () => {
      globalListeners.delete(listener);
    };
  }

  function subscribeEntity(entityId: string, listener: Listener): () => void {
    let set = entityListeners.get(entityId);
    if (!set) {
      set = new Set<Listener>();
      entityListeners.set(entityId, set);
    }
    set.add(listener);
    return () => {
      const currentSet = entityListeners.get(entityId);
      if (!currentSet) return;
      currentSet.delete(listener);
      if (currentSet.size === 0) {
        entityListeners.delete(entityId);
      }
    };
  }

  function subscribeEntities(entityIds: string[], listener: Listener): () => void {
    const uniqueIds = Array.from(new Set(entityIds));
    const unsubs = uniqueIds.map((id) => subscribeEntity(id, listener));
    return () => {
      for (const unsub of unsubs) {
        unsub();
      }
    };
  }

  return {
    getSnapshot,
    getEntity,
    setAll,
    upsertEntity,
    removeEntity,
    patchEntity,
    patchEntities,
    clear,
    subscribeAll,
    subscribeEntity,
    subscribeEntities,
  };
}

export const entityStore = createEntityStore();

export function useEntitiesMap(): Record<string, HaEntity> {
  return useSyncExternalStore(
    entityStore.subscribeAll,
    entityStore.getSnapshot,
    entityStore.getSnapshot,
  );
}

export function useEntity(entityId: string | null): HaEntity | undefined {
  const subscribe = useCallback(
    (onStoreChange: Listener) => {
      if (!entityId) return () => {};
      return entityStore.subscribeEntity(entityId, onStoreChange);
    },
    [entityId],
  );

  const getSnapshot = useCallback(
    () => (entityId ? entityStore.getEntity(entityId) : undefined),
    [entityId],
  );

  return useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
}

export interface EntityEntry {
  id: string;
  entity: HaEntity | null;
}

export function useEntitiesSubset(entityIds: string[]): EntityEntry[] {
  const idsKey = entityIds.join("\u0000");
  const stableIds = useMemo(
    () => (idsKey ? idsKey.split("\u0000") : []),
    [idsKey],
  );

  const cacheRef = useRef<{
    idsKey: string;
    result: EntityEntry[];
  }>({ idsKey: "", result: [] });

  const subscribe = useCallback(
    (onStoreChange: Listener) =>
      entityStore.subscribeEntities(stableIds, onStoreChange),
    [stableIds],
  );

  const getSnapshot = useCallback(() => {
    const prev = cacheRef.current;
    if (
      prev.idsKey === idsKey &&
      prev.result.length === stableIds.length &&
      prev.result.every(
        (entry, index) =>
          entry.id === stableIds[index] &&
          entry.entity === (entityStore.getEntity(entry.id) ?? null),
      )
    ) {
      return prev.result;
    }

    const nextResult: EntityEntry[] = stableIds.map((id) => ({
      id,
      entity: entityStore.getEntity(id) ?? null,
    }));
    cacheRef.current = { idsKey, result: nextResult };
    return nextResult;
  }, [idsKey, stableIds]);

  return useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
}
