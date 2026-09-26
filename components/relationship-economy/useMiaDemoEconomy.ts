"use client";

import { useCallback, useEffect, useState } from "react";
import {
  createEmptyMiaDemoState,
  MIA_ECONOMY_STORAGE_KEY,
  parseMiaDemoState,
  recordMiaMockGift,
  startMiaMockSubscription,
  type MiaGiftId,
  type MiaRelationshipDemoState,
} from "@/lib/miaRelationshipEconomy";

const LOCAL_UPDATE_EVENT = "jume:mia-demo-economy-updated";

function readSavedState(): MiaRelationshipDemoState {
  const raw = window.localStorage.getItem(MIA_ECONOMY_STORAGE_KEY);
  if (raw === null) return createEmptyMiaDemoState();
  const parsed = parseMiaDemoState(JSON.parse(raw));
  if (!parsed) throw new Error("The saved demo state is invalid. Reset the local demo to continue.");
  return parsed;
}

export function useMiaDemoEconomy() {
  const [state, setState] = useState<MiaRelationshipDemoState>(createEmptyMiaDemoState);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(() => {
    try {
      setState(readSavedState());
      setError(null);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "The local demo state could not be read.");
    } finally {
      setReady(true);
    }
  }, []);

  useEffect(() => {
    refresh();
    const onLocalUpdate = () => refresh();
    const onStorage = (event: StorageEvent) => {
      if (event.key === MIA_ECONOMY_STORAGE_KEY || event.key === null) refresh();
    };
    window.addEventListener(LOCAL_UPDATE_EVENT, onLocalUpdate);
    window.addEventListener("storage", onStorage);
    return () => {
      window.removeEventListener(LOCAL_UPDATE_EVENT, onLocalUpdate);
      window.removeEventListener("storage", onStorage);
    };
  }, [refresh]);

  const save = useCallback((next: MiaRelationshipDemoState) => {
    try {
      window.localStorage.setItem(MIA_ECONOMY_STORAGE_KEY, JSON.stringify(next));
      setState(next);
      setError(null);
      window.dispatchEvent(new Event(LOCAL_UPDATE_EVENT));
    } catch (reason) {
      const message = reason instanceof Error ? reason.message : "The local demo state could not be saved.";
      setError(message);
      throw reason;
    }
  }, []);

  const subscribe = useCallback(() => {
    save(startMiaMockSubscription(state, new Date().toISOString()));
  }, [save, state]);

  const addGift = useCallback((giftId: MiaGiftId) => {
    save(recordMiaMockGift(state, giftId, new Date().toISOString(), crypto.randomUUID()));
  }, [save, state]);

  const setMockSubscription = useCallback((subscribed: boolean) => {
    if (subscribed) {
      subscribe();
      return;
    }
    save({ ...state, subscribed: false, subscribedAt: null, gifts: [...state.gifts] });
  }, [save, state, subscribe]);

  const reset = useCallback(() => {
    try {
      window.localStorage.removeItem(MIA_ECONOMY_STORAGE_KEY);
      setState(createEmptyMiaDemoState());
      setError(null);
      setReady(true);
      window.dispatchEvent(new Event(LOCAL_UPDATE_EVENT));
    } catch (reason) {
      const message = reason instanceof Error ? reason.message : "The local demo could not be reset.";
      setError(message);
      throw reason;
    }
  }, []);

  return { state, ready, error, subscribe, addGift, setMockSubscription, reset };
}