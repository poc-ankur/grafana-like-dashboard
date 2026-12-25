/** ProjectNote: an invented or in-house tenant is never allowed to read as a customer. */

import { render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it } from 'vitest'
import { useScope } from '../../../shared/scope/scopeStore'
import { ProjectNote } from './ProjectNote'

const show = (fleetId: string) => {
  useScope.setState({ fleetId })
  return render(<ProjectNote />)
}

describe('ProjectNote', () => {
  beforeEach(() => useScope.setState({ fleetId: 'zypp-del' }))

  it('labels the truck project as an assumed tenant, never a customer', () => {
    show('haul-trk')
    expect(screen.getByText('Assumed tenant · not a Bytebeam customer')).toBeVisible()
  })

  it("marks Bytebeam's own platform project as internal", () => {
    show('platform')
    expect(screen.getByText('Internal · Bytebeam platform')).toBeVisible()
  })

  it('says nothing about a project the research backs', () => {
    const { container } = show('zypp-del')
    expect(container).toBeEmptyDOMElement()
  })
})
