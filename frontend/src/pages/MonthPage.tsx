import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import type { CSSProperties } from 'react'
import { signOut } from 'firebase/auth'
import { auth } from '../firebase'
import type { NoteUpdate } from '../api'
import { formatMonth, formatShortMonth, shiftMonth } from '../month'
import type { YearMonth } from '../month'
import type { Note, NoteKind, NoteType } from '../notes'
import Composer from '../components/Composer'
import NoteRow from '../components/NoteRow'
import ListSkeleton from '../components/ListSkeleton'
import PageHeader from '../components/PageHeader'
import PullIndicator from '../components/PullIndicator'
import ViewTabs from '../components/ViewTabs'
import { useGoalStores } from '../goalStoresContext'
import { useNoteStores } from '../noteStoresContext'
import { useKeyboardInset } from '../useKeyboardInset'
import { usePullToRefresh } from '../usePullToRefresh'
import { useRefreshOnReturn } from '../useRefreshOnReturn'
import { useManualRefresh } from '../useManualRefresh'

const NOTICE_MS = 5000

const AUTO_REFRESH_MIN_MS = 30_000

const DEFAULT_COMPOSER_HEIGHT = 112

const SECTIONS: { type: NoteType; title: string }[] = [
  { type: 'event', title: 'Events' },
  { type: 'learn', title: 'Learned' },
  { type: 'next', title: 'Next steps' },
]

interface MonthPageProps {
  month: YearMonth
  onNavigate: (month: YearMonth) => void
  onOpenGoals: () => void
}

export default function MonthPage({ month, onNavigate, onOpenGoals }: MonthPageProps) {
  const noteStores = useNoteStores()
  const [store] = useState(() => noteStores.get(month))
  const { notes, loaded, loadError, refreshError, error, pendingDelete, savingIds } =
    useSyncExternalStore(store.subscribe, store.getState)
  const [editing, setEditing] = useState<Note | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const noticeTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const keyboardInset = useKeyboardInset()
  const [composerHeight, setComposerHeight] = useState(DEFAULT_COMPOSER_HEIGHT)
  const lastLoadStartedAt = useRef(0)
  const mounted = useRef(true)
  const mainRef = useRef<HTMLElement>(null)
  const goalStores = useGoalStores()

  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
      if (noticeTimer.current) clearTimeout(noticeTimer.current)
    }
  }, [])

  useEffect(() => {
    lastLoadStartedAt.current = Date.now()
    void store.refresh()
    return () => {
      void store.flush()
    }
  }, [store])

  const { refreshing, refresh } = useManualRefresh(() => {
    lastLoadStartedAt.current = Date.now()
    return store.refresh()
  })

  useRefreshOnReturn(() => {
    if (!loaded || Date.now() - lastLoadStartedAt.current < AUTO_REFRESH_MIN_MS) return
    refresh()
  })

  const pull = usePullToRefresh(mainRef, { onRefresh: refresh, enabled: loaded, refreshing })

  function showNotice(message: string) {
    if (noticeTimer.current) clearTimeout(noticeTimer.current)
    setNotice(message)
    noticeTimer.current = setTimeout(() => setNotice(null), NOTICE_MS)
  }

  function handleSave(input: {
    type: NoteType
    text: string
    kind: NoteKind | null
    month: YearMonth
  }) {
    if (!editing) return
    const moving = input.month.year !== month.year || input.month.month !== month.month
    const update: NoteUpdate = {}
    if (input.type !== editing.type) update.type = input.type
    if (input.text !== editing.text) update.text = input.text
    if (input.kind !== (editing.kind ?? null)) update.kind = input.kind
    if (moving) update.moveTo = input.month
    setEditing(null)
    if (Object.keys(update).length === 0) return

    void store.save(editing, update).then((result) => {
      if (result === 'moved' && mounted.current) {
        showNotice(`Saved and moved to ${formatShortMonth(input.month)}`)
      }
    })
  }

  function handleDelete(note: Note) {
    if (savingIds.has(note.id)) return
    if (editing?.id === note.id) setEditing(null)
    store.remove(note)
    if (noticeTimer.current) clearTimeout(noticeTimer.current)
    setNotice(null)
  }

  async function handleSignOut() {
    await Promise.all([noteStores.flushAll(), goalStores.flushAll()])
    await signOut(auth)
  }

  return (
    <div className="min-h-dvh bg-gray-50 text-gray-900">
      <PageHeader
        title={formatMonth(month)}
        previousLabel="Previous month"
        nextLabel="Next month"
        onPrevious={() => onNavigate(shiftMonth(month, -1))}
        onNext={() => onNavigate(shiftMonth(month, 1))}
      >
        <ViewTabs month={month} goalsYear={month.year} active="month" onSwitch={onOpenGoals} />
      </PageHeader>

      <main
        ref={mainRef}
        className="mx-auto max-w-2xl px-4 pt-4"
        style={{ paddingBottom: `calc(${composerHeight}px + 4rem)` }}
      >
        <PullIndicator distance={pull.distance} state={pull.state} />

        {loadError && (
          <div
            role="alert"
            className="mb-4 flex items-center justify-between gap-4 rounded-lg bg-red-50 py-1 pr-1 pl-4 text-sm text-red-700"
          >
            <span>Couldn&apos;t load notes for {formatMonth(month)}.</span>
            <button
              type="button"
              onClick={() => void store.refresh()}
              className="min-h-11 cursor-pointer rounded-lg px-4 font-semibold"
            >
              Retry
            </button>
          </div>
        )}

        {refreshError && (
          <p role="alert" className="mb-4 rounded-lg bg-red-50 px-4 py-3 text-sm text-red-700">
            {refreshError}
          </p>
        )}

        {error && (
          <p role="alert" className="mb-4 rounded-lg bg-red-50 px-4 py-3 text-sm text-red-700">
            {error}
          </p>
        )}

        {!loaded
          ? !loadError && <ListSkeleton label="Loading notes" lists={SECTIONS.length} headings />
          : SECTIONS.map(({ type, title }) => {
              const items = notes.filter((n) => n.type === type)
              return (
                <section key={type} aria-labelledby={`section-${type}`} className="mb-6">
                  <h2 id={`section-${type}`} className="mb-2 text-sm font-semibold text-gray-700">
                    {title}
                  </h2>
                  {items.length === 0 ? (
                    <p className="text-sm text-gray-500">Nothing yet. Add one below.</p>
                  ) : (
                    <ul className="m-0 list-none overflow-hidden rounded-lg bg-white p-0 shadow-sm">
                      {items.map((note) => (
                        <NoteRow
                          key={note.id}
                          note={note}
                          onDelete={() => handleDelete(note)}
                          onEdit={() => setEditing((cur) => (cur?.id === note.id ? cur : note))}
                          editing={editing?.id === note.id}
                          saving={savingIds.has(note.id)}
                        />
                      ))}
                    </ul>
                  )}
                </section>
              )
            })}

        <div className="flex justify-end">
          <button
            type="button"
            onClick={handleSignOut}
            className="min-h-11 min-w-11 cursor-pointer text-right text-sm text-gray-500"
          >
            Sign out
          </button>
        </div>
      </main>

      {(pendingDelete || notice) && (
        <div
          role="status"
          style={
            {
              '--composer-height': `${composerHeight}px`,
              '--keyboard-inset': `${keyboardInset}px`,
            } as CSSProperties
          }
          className="fixed inset-x-0 bottom-[calc(var(--composer-height)+0.5rem+var(--keyboard-inset))] z-20 flex justify-center px-4"
        >
          {pendingDelete ? (
            <div className="flex items-center gap-4 rounded-full bg-gray-900 py-1 pr-1 pl-5 text-sm text-white shadow-lg">
              <span>Deleted</span>
              <button
                type="button"
                onClick={store.undo}
                className="min-h-10 cursor-pointer rounded-full px-4 font-semibold text-white underline"
              >
                Undo
              </button>
            </div>
          ) : (
            <div className="rounded-full bg-gray-900 px-5 py-3 text-sm text-white shadow-lg">
              {notice}
            </div>
          )}
        </div>
      )}

      <Composer
        onAdd={store.add}
        editing={editing}
        month={month}
        onSave={handleSave}
        onCancel={() => setEditing(null)}
        onHeightChange={setComposerHeight}
      />
    </div>
  )
}
