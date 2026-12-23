/**
 * Shared E2E helpers.
 *
 * Sign-in is the precondition for every journey, so it lives here rather than
 * being retyped. It goes through the real form — not a storage injection —
 * because the route guard and the redirect-back behaviour are part of what
 * these tests cover.
 */

import { expect, type Page } from '@playwright/test'

export const TEST_USER = 'operator@fleet.test'

/** Signs in through the form and waits for the dashboard to be interactive. */
export async function signIn(page: Page, path = '/dashboards'): Promise<void> {
  await page.goto(path)

  // The guard sends an unauthenticated visit to /login.
  await expect(page.getByRole('heading', { name: 'Sign in to BytePrism' })).toBeVisible()

  await page.getByLabel('Email', { exact: true }).fill(TEST_USER)
  await page.getByLabel('Password', { exact: true }).fill('demo')
  await page.getByRole('button', { name: 'Sign in', exact: true }).click()

  // The boot screen covers the app for a beat after sign-in; the app is ready once it is gone.
  await expect(page.getByRole('status', { name: 'Loading BytePrism' })).toBeHidden()
  await expect(page.getByRole('heading', { name: 'Fleet Overview' })).toBeVisible()
  await expect(page.getByText('Restoring your dashboard…')).toBeHidden()
}

/** Every panel renders as a labelled group; the label starts with its title. */
export function panel(page: Page, title: string) {
  return page.getByRole('group', { name: new RegExp(`^${escapeRegExp(title)},`) })
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}
