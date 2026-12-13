import { EventEmitter } from "node:events";

const liveEmitter = new EventEmitter();
liveEmitter.setMaxListeners(50);

const LIVE_EVENT = "live-update";
let pendingTimer: ReturnType<typeof setTimeout> | null = null;

export function notifyLiveSubscribers(): void {
  if (pendingTimer) {
    return;
  }

  pendingTimer = setTimeout(() => {
    pendingTimer = null;
    liveEmitter.emit(LIVE_EVENT);
  }, 800);
}

export function subscribeLiveUpdates(listener: () => void): () => void {
  liveEmitter.on(LIVE_EVENT, listener);
  return () => {
    liveEmitter.off(LIVE_EVENT, listener);
  };
}
