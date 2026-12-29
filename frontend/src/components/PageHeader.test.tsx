import { fireEvent, render, screen, within } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import PageHeader from './PageHeader'

function renderHeader() {
  const onPrevious = vi.fn()
  const onNext = vi.fn()
  render(
    <PageHeader
      title="September 2026"
      previousLabel="Previous month"
      nextLabel="Next month"
      onPrevious={onPrevious}
      onNext={onNext}
    >
      <nav aria-label="Views" />
    </PageHeader>
  )
  return { onPrevious, onNext }
}

describe('PageHeader', () => {
  it('names the app in the banner', () => {
    renderHeader()

    expect(within(screen.getByRole('banner')).getByText('owlet')).toBeInTheDocument()
  })

  it('keeps the title as the only level-1 heading, not the app name', () => {
    renderHeader()

    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1)
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('September 2026')
  })

  it('moves to the previous and next period from the arrows', () => {
    const { onPrevious, onNext } = renderHeader()

    fireEvent.click(screen.getByRole('button', { name: 'Previous month' }))
    fireEvent.click(screen.getByRole('button', { name: 'Next month' }))

    expect(onPrevious).toHaveBeenCalledOnce()
    expect(onNext).toHaveBeenCalledOnce()
  })
})
