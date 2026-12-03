// Flow contract: local pulse capture and authorized incident sharing describe where the readings go before pairing.
// @vitest-environment jsdom
import React from 'react'
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, expect, it } from 'vitest'
import { BrowserHeartRatePanel } from '../src/devices/BrowserHeartRatePanel.js'

afterEach(cleanup)

it('describes live incident sharing without changing the browser-local demo', () => {
  const view = render(<BrowserHeartRatePanel locale="en" allowSimulation />)
  expect(screen.getByText(/readings stay in this browser/iu)).toBeTruthy()
  expect(screen.getByRole('button', { name: 'Use simulated device' })).toBeTruthy()

  view.rerender(<BrowserHeartRatePanel locale="en" incidentSharing allowSimulation />)
  expect(screen.getByText(/your assigned responder can view the readings you send/iu)).toBeTruthy()
  expect(screen.queryByText(/readings stay in this browser/iu)).toBeNull()
  expect(screen.queryByRole('button', { name: 'Use simulated device' })).toBeNull()
})
