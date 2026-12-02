import { useEffect, useState } from 'react'
import { onAuthStateChanged } from 'firebase/auth'
import type { User } from 'firebase/auth'
import { auth } from './firebase'
import { currentMonth, monthPath, parseMonthPath } from './month'
import type { YearMonth } from './month'
import LoginPage from './pages/LoginPage'
import MonthPage from './pages/MonthPage'

function pinnedFromLocation(): YearMonth | null {
  return parseMonthPath(window.location.pathname)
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
      if (next === null) setToday(currentMonth())
    }
    window.addEventListener('popstate', onPopState)
    return () => window.removeEventListener('popstate', onPopState)
  }, [])

  function navigate(next: YearMonth) {
    window.history.pushState(null, '', monthPath(next))
    setPinned(next)
  }

  if (user === undefined) return null
  if (!user) return <LoginPage />
  return <MonthPage key={monthPath(month)} month={month} onNavigate={navigate} />
}
