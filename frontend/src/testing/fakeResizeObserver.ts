import { act } from '@testing-library/react'

let installed: FakeResizeObserver[] | null = null

class FakeResizeObserver implements ResizeObserver {
  readonly targets = new Set<Element>()
  private readonly callback: ResizeObserverCallback

  constructor(callback: ResizeObserverCallback) {
    this.callback = callback
    installed?.push(this)
  }

  observe(target: Element) {
    this.targets.add(target)
  }

  unobserve(target: Element) {
    this.targets.delete(target)
  }

  disconnect() {
    this.targets.clear()
  }

  fire() {
    if (this.targets.size === 0) return
    const entries: ResizeObserverEntry[] = [...this.targets].map((target) => ({
      target,
      contentRect: target.getBoundingClientRect(),
      borderBoxSize: [],
      contentBoxSize: [],
      devicePixelContentBoxSize: [],
    }))
    this.callback(entries, this)
  }
}

export function installFakeResizeObserver() {
  installed = []
  globalThis.ResizeObserver = FakeResizeObserver
}

export function uninstallFakeResizeObserver() {
  if (!installed) return
  installed = null
  delete (globalThis as { ResizeObserver?: unknown }).ResizeObserver
}

export function observedElements(): Element[] {
  return (installed ?? []).flatMap((o) => [...o.targets])
}

export function triggerResize() {
  act(() => (installed ?? []).forEach((o) => o.fire()))
}
