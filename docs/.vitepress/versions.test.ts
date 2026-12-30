import { afterEach, describe, expect, it, vi } from 'vitest'
import { versionsNav } from './versions'

const versions = ['2.2.0', '3.0.1', '3.0.2']

/** The title of the menu, and the texts of the items in each of its groups. */
async function menu(docsVersion: string, packageVersion: string) {
  const nav = (await versionsNav(docsVersion, packageVersion)) as {
    text: string
    items: { items: { text: string }[] }[]
  }
  return [nav.text, ...nav.items.map(({ items }) => items.map(({ text }) => text).join(', '))]
}

function stubList(list: { versions: string[]; tags: Record<string, string> }) {
  vi.stubGlobal('fetch', async () => ({ ok: true, json: async () => list }))
}

describe('versionsNav', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  it('adds the released version when the list does not have it yet', async () => {
    stubList({ versions, tags: { latest: '3.0.2' } })
    expect(await menu('latest', '3.1.0')).toEqual([
      '3.1.0',
      'Development (master), 3.1.0 (latest), 3.0.2, 2.2.0',
      '3.1.0 (latest), 3.0.2, 3.0.1, 2.2.0',
    ])
  })

  it('keeps the tags when the docs of an older release are built again', async () => {
    stubList({ versions: [...versions, '3.1.0'], tags: { latest: '3.1.0' } })
    expect(await menu('3.0.2', '3.0.2')).toEqual([
      '3.0.2',
      'Development (master), 3.1.0 (latest), 3.0.2, 2.2.0',
      '3.1.0 (latest), 3.0.2, 3.0.1, 2.2.0',
    ])
  })

  it('tags a prerelease as next', async () => {
    stubList({ versions, tags: { latest: '3.0.2' } })
    expect(await menu('next', '3.1.0-beta.1')).toEqual([
      '3.1.0-beta.1',
      'Development (master), 3.1.0-beta.1 (next), 3.0.2 (latest), 2.2.0',
      '3.1.0-beta.1 (next), 3.0.2 (latest), 3.0.1, 2.2.0',
    ])
  })

  it('offers the released version when the list is not available', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    vi.stubGlobal('fetch', async () => {
      throw new Error('down')
    })
    expect(await menu('latest', '3.1.0')).toEqual([
      '3.1.0',
      'Development (master), 3.1.0 (latest)',
      '3.1.0 (latest)',
    ])
  })

  it('does not add the placeholder version', async () => {
    stubList({ versions, tags: { latest: '3.0.2' } })
    expect(await menu('master', '0.0.0-development')).toEqual([
      'Development (master)',
      'Development (master), 3.0.2 (latest), 2.2.0',
      '3.0.2 (latest), 3.0.1, 2.2.0',
    ])
  })
})
