import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { signOut } from 'firebase/auth'
import { Bot } from 'lucide-react'
import { auth } from '../firebase'
import type { NoteUpdate } from '../api'
import { formatMonth, formatShortMonth, shiftMonth } from '../month'
import type { YearMonth } from '../month'
import type { Note, NoteKind, NoteType } from '../notes'
import AddNoteForm from '../components/AddNoteForm'
import EditNoteForm from '../components/EditNoteForm'
import { editDraftFor } from '../editDraft'
import type { EditDraft } from '../editDraft'
import NoteRow from '../components/NoteRow'
import NoteSection from '../components/NoteSection'
import ListSkeleton from '../components/ListSkeleton'
import { describeNoteSources } from '../noteSources'
import { PAGE_WIDTH } from '../layout'
import PageHeader from '../components/PageHeader'
import PullIndicator from '../components/PullIndicator'
import ViewTabs from '../components/ViewTabs'
import { useGoalStores } from '../goalStoresContext'
import { useNoteStores } from '../noteStoresContext'
import { useKeyboardInset } from '../useKeyboardInset'
import { usePullToRefresh } from '../usePullToRefresh'
import { useRefreshOnReturn } from '../useRefreshOnReturn'
import { useManualRefresh } from '../useManualRefresh'
import { useSectionAdds } from '../useSectionAdds'

const NOTICE_MS = 5000

const AUTO_REFRESH_MIN_MS = 30_000

const SECTIONS_GRID = 'lg:grid-cols-3 lg:items-start'

const SECTIONS: { type: NoteType; title: string; addLabel: string }[] = [
  { type: 'event', title: 'Events', addLabel: 'Add event' },
  { type: 'learn', title: 'Learned', addLabel: 'Add learning' },
  { type: 'next', title: 'Next steps', addLabel: 'Add next step' },
]

type OpenForm =
  { kind: 'add'; type: NoteType } | { kind: 'edit'; note: Note; draft: EditDraft } | null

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
  const [open, setOpen] = useState<OpenForm>(null)
  const sectionAdds = useSectionAdds(store.add)
  const returnFocusTo = useRef<string | null>(null)
  const addButtons = useRef<Partial<Record<NoteType, HTMLButtonElement | null>>>({})
  const [notice, setNotice] = useState<string | null>(null)
  const noticeTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const keyboardInset = useKeyboardInset()
  const lastLoadStartedAt = useRef(0)
  const mounted = useRef(true)
  const mainRef = useRef<HTMLElement>(null)
  const goalStores = useGoalStores()
  const sources = describeNoteSources(notes)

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

  function closeAdd(type: NoteType) {
    sectionAdds.clear(type)
    setOpen(null)
  }

  function closeEditor(note: Note) {
    returnFocusTo.current = note.id
    setOpen(null)
  }

  function focusReturnedRow(noteId: string, button: HTMLButtonElement | null) {
    if (!button || returnFocusTo.current !== noteId) return
    returnFocusTo.current = null
    button.focus()
  }

  function handleSave(
    editing: Note,
    input: { type: NoteType; text: string; kind: NoteKind | null; month: YearMonth }
  ) {
    const moving = input.month.year !== month.year || input.month.month !== month.month
    const update: NoteUpdate = {}
    if (input.type !== editing.type) update.type = input.type
    if (input.text !== editing.text) update.text = input.text
    if (input.kind !== (editing.kind ?? null)) update.kind = input.kind
    if (moving) update.moveTo = input.month
    if (Object.keys(update).length === 0) {
      closeEditor(editing)
      return
    }
    addButtons.current[moving ? editing.type : input.type]?.focus()
    setOpen(null)

    void store.save(editing, update).then((result) => {
      if (result === 'moved' && mounted.current) {
        showNotice(`Saved and moved to ${formatShortMonth(input.month)}`)
      }
    })
  }

  function handleDelete(note: Note) {
    if (savingIds.has(note.id)) return
    store.remove(note)
    if (noticeTimer.current) clearTimeout(noticeTimer.current)
    setNotice(null)
  }

  async function handleSignOut() {
    await Promise.all([noteStores.flushAll(), goalStores.flushAll()])
    await signOut(auth)
  }

  function renderRow(note: Note) {
    if (open?.kind === 'edit' && open.note.id === note.id) {
      const editing = open.note
      return (
        <li key={note.id} className="border-b border-gray-100 bg-blue-50 px-4 py-2">
          <EditNoteForm
            draft={open.draft}
            onDraftChange={(draft) => setOpen({ kind: 'edit', note: editing, draft })}
            onSave={(input) => handleSave(editing, input)}
            onCancel={() => closeEditor(editing)}
          />
        </li>
      )
    }
    return (
      <NoteRow
        key={note.id}
        note={note}
        onDelete={() => handleDelete(note)}
        onEdit={() => setOpen({ kind: 'edit', note, draft: editDraftFor(note, month) })}
        saving={savingIds.has(note.id)}
        showSource={sources.perRow}
        editButtonRef={(button) => focusReturnedRow(note.id, button)}
      />
    )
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

      <main ref={mainRef} className={`mx-auto ${PAGE_WIDTH} px-4 pt-4 pb-24`}>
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

        {loaded && sources.line && (
          <p className="mb-4 flex items-center gap-2 text-sm text-gray-500">
            <Bot aria-hidden="true" className="size-4 shrink-0" />
            {sources.line}
          </p>
        )}

        {!loaded ? (
          !loadError && (
            <ListSkeleton
              label="Loading notes"
              lists={SECTIONS.length}
              headings
              className={SECTIONS_GRID}
            />
          )
        ) : (
          <div className={`grid gap-6 ${SECTIONS_GRID}`}>
            {SECTIONS.map(({ type, title, addLabel }) => (
              <NoteSection
                key={type}
                type={type}
                title={title}
                count={notes.filter((n) => n.type === type).length}
                addLabel={addLabel}
                onStartAdding={() => setOpen({ kind: 'add', type })}
                addButtonRef={(button) => (addButtons.current[type] = button)}
                addForm={
                  open?.kind === 'add' && open.type === type ? (
                    <AddNoteForm
                      type={type}
                      add={sectionAdds.adds[type]}
                      onChange={(fields) => sectionAdds.update(type, fields)}
                      onSubmit={() => sectionAdds.submit(type)}
                      onClose={() => closeAdd(type)}
                    />
                  ) : null
                }
              >
                {notes.filter((n) => n.type === type).map(renderRow)}
              </NoteSection>
            ))}
          </div>
        )}

        <div className="mt-6 flex justify-end">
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
          style={{ bottom: keyboardInset }}
          className="fixed inset-x-0 z-20 flex justify-center px-4 pb-[calc(0.5rem+env(safe-area-inset-bottom))]"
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
    </div>
  )
}
