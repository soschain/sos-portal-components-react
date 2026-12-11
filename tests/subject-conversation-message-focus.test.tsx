// Flow contract: project an authorised encounter entry into the concrete shared transcript surface so hosts can focus the exact message.
// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, expect, it } from 'vitest'
import { SubjectConversationChat } from '../src/SubjectConversationChat.js'

afterEach(cleanup)

it('exposes the supplied encounter entry identifier on its focusable row', () => {
  const entry = {
    id: 'thread:message-1',
    createdAt: '2026-11-06T10:00:00.000Z',
    direction: 'incoming',
    sender: { id: 'PractitionerRole/one', name: 'Clinic' },
    content: { kind: 'text', text: 'Appointment confirmed' },
  } as const
  render(<SubjectConversationChat entries={[entry]} currentUser={{id:'individual',name:'Example'}} onSendText={() => {}} />)
  const row = screen.getByText(entry.content.text, { exact: true }).closest('li')
  expect(row?.getAttribute('data-entry-id')).toBe(entry.id)
  row?.focus()
  expect(document.activeElement).toBe(row)
})
