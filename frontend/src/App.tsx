import { useEffect, useState } from 'react'
import { onAuthStateChanged } from 'firebase/auth'
import type { User } from 'firebase/auth'
import { auth } from './firebase'
import { currentMonth, monthPath, parseMonthPath, sameMonth } from './month'
import type { YearMonth } from './month'
import LoginPage from './pages/LoginPage'
import MonthPage from './pages/MonthPage'
import GoalsProvider from './GoalsProvider'
import NotesProvider from './NotesProvider'
import { useRefreshOnReturn } from './useRefreshOnReturn'

function pinnedFromLocation(): YearMonth | null {
  return parseMonthPath(window.location.pathname)
}

function keepOrCurrent(previous: YearMonth): YearMonth {
  const now = currentMonth()
  return sameMonth(previous, now) ? previous : now
}

export default function App() {
  const [user, setUser] = useState<User | null | undefined>(undefined)
  const [pinned, setPinned] = useState<YearMonth | null>(pinnedFromLocation)
  const [today, setToday] = useState<YearMonth>(currentMonth)
  const month = pinned ?? today

  useEffect(() => {
    return onAuthStateChanged(auth, setUser)
  }, [])

  useEffect(() => {
    if (pinned === null && window.location.pathname !== '/') {
      window.history.replaceState(null, '', '/')
    }
  }, [pinned])

  useEffect(() => {
    const onPopState = () => {
      const next = pinnedFromLocation()
      setPinned(next)
      if (next === null) setToday(keepOrCurrent)
    }
    window.addEventListener('popstate', onPopState)
    return () => window.removeEventListener('popstate', onPopState)
  }, [])

  useRefreshOnReturn(() => setToday(keepOrCurrent))

  function navigate(next: YearMonth) {
    window.history.pushState(null, '', monthPath(next))
    setPinned(next)
  }

  if (user === undefined) return null
  if (!user) return <LoginPage />
  return (
    <GoalsProvider>
      <NotesProvider>
        <MonthPage key={monthPath(month)} month={month} onNavigate={navigate} />
      </NotesProvider>
    </GoalsProvider>
  )
}
