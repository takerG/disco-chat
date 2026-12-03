import type {} from '@deepseek-ai/dsh-commands/types'
import type { SessionEventSource, SessionEventLikeEntry } from '@deepseek-ai/dsh-api-session-controller/client'

/** A shared notification per mounted Session. Failed and unrelated commands do not change the watermark. */
export function resetWatermark(events: SessionEventSource) {
  const pending = new Map<string, number>()
  const listeners = new Set<() => void>()
  let through = -1
  let stop: (() => void) | undefined
  function observe(entries: readonly SessionEventLikeEntry[]) {
    const before = through
    for (const { event } of entries) {
      if (event.type === 'command/run' && event.data.name === 'voices' && event.data.args?.trim() === 'reset') {
        pending.set(event.data.commandId, event.seq)
      } else if (event.type === 'command/done') {
        const seq = pending.get(event.data.commandId)
        if (seq !== undefined && event.data.kind === 'success') through = Math.max(through, seq)
        pending.delete(event.data.commandId)
      }
    }
    if (through !== before) for (const notify of listeners) notify()
  }
  function update() {
    const snapshot = events.getSnapshot()
    if (snapshot.change.kind === 'append') observe(snapshot.change.entries)
    else if (snapshot.change.kind === 'replace' || snapshot.change.kind === 'prepend') {
      // The two command records may be on opposite sides of a loaded history page.
      pending.clear()
      observe(snapshot.entries)
    }
  }
  return {
    getSnapshot: () => through,
    subscribe(notify: () => void) {
      listeners.add(notify)
      if (!stop) {
        stop = events.subscribe(update)
        observe(events.getSnapshot().entries)
      }
      return () => {
        listeners.delete(notify)
        if (!listeners.size) {
          stop?.()
          stop = undefined
          pending.clear()
        }
      }
    },
  }
}
