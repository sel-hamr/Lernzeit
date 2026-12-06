import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { FeedbackProvider } from '@/components/ui/feedback'
import { ChangePasswordDialog } from './ChangePasswordDialog'

const render = (open: boolean) =>
  renderToStaticMarkup(createElement(FeedbackProvider, null, createElement(ChangePasswordDialog, { open, onClose: () => {} })))

describe('Settings → Account → Change password', () => {
  it('asks for the current password and the new one twice, for the password manager to fill', () => {
    const html = render(true)
    expect(html).toContain('>Change password</h2>')
    expect(html).toMatch(/<input[^>]*id="current-password"[^>]*type="password"[^>]*autoComplete="current-password"/)
    expect(html.match(/<input[^>]*type="password"[^>]*autoComplete="new-password"/g)).toHaveLength(2)
    expect(html).toContain('Your other browsers and phones are signed out')
  })

  it('renders nothing while closed', () => {
    expect(render(false)).not.toContain('>Change password</h2>')
  })
})
