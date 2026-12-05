import { describe, expect, it, vi } from 'vitest'
import { ApiError } from '@/api/errors'
import type { TagDecisionResult, TagRow } from '@/api/types'
import fixture from '@/fixtures/tag-rows.json'
import { attachInstruction, cellKey, editFor, EMPTY_STAGING, listFile, listItems, matches, runSave, stagingReducer, tableRows, type Edit, type Staging, type StagingAction } from './tagging'

const rows = fixture.rows as unknown as TagRow[]
const SQL = rows[0]
const PYTHON = rows[1]

const edit = (row: TagRow, suite: string, action: Parameters<typeof editFor>[2]) => editFor(row, suite, action)!
const stage = (s: Staging, ...edits: Edit[]) => stagingReducer(s, { type: 'stage', edits })
const result = (over: Partial<TagDecisionResult> = {}): TagDecisionResult => ({ applied: 1, warnings: [], unapplied: [], rows: [], job: null, ...over })

describe('editFor', () => {
  it('builds the decision the server takes', () => {
    expect(edit(PYTHON, 'esco', { action: 'use_alt', index: 3 }).decision).toEqual({
      unit_key: PYTHON.unit_key, suite: 'esco', base_fp: PYTHON.taxonomies.esco.base_fp, action: 'use_alt', alt_index: 3,
      alt_ids: PYTHON.taxonomies.esco.alternatives.map((a) => a.id),
    })
    expect(edit(SQL, 'esco', { action: 'use_my_tag', tag: { id: 'esco:skill:x', label: 'X' } }).decision.hint).toBe('esco:skill:x')
    expect(edit(SQL, 'esco', { action: 'search', hint: ' ' }).decision.action).toBe('reject')
    expect(edit(SQL, 'esco', { action: 'search', hint: 'databases' }).decision).toMatchObject({ action: 'retry', hint: 'databases' })
  })

  it('does not offer what cannot be decided', () => {
    expect(editFor(rows[11], 'onet', { action: 'mark_gap' })).toBeNull() // not applicable
    expect(editFor(rows[6], 'esco', { action: 'approve' })).toBeNull() // already your decision
    expect(editFor(SQL, 'esco', { action: 'use_alt', index: 2 })).toBeNull() // no such alternative
    expect(edit(rows[9], 'esco', { action: 'approve' }).status).toBe('Gap (you)')
  })
})

describe('staging', () => {
  it('stages, then undoes one step at a time', () => {
    const a = stage(EMPTY_STAGING, edit(SQL, 'esco', { action: 'approve' }))
    const b = stage(a, edit(SQL, 'esco', { action: 'mark_gap' }))
    expect(b.edits[cellKey(SQL.unit_key, 'esco')].decision.action).toBe('mark_gap')
    const back = stagingReducer(b, { type: 'undo' })
    expect(back.edits[cellKey(SQL.unit_key, 'esco')].decision.action).toBe('approve')
    expect(stagingReducer(back, { type: 'undo' }).edits).toEqual({})
  })

  it('takes a bulk accept back in one step', () => {
    const bulk = stage(EMPTY_STAGING, edit(SQL, 'esco', { action: 'approve' }), edit(PYTHON, 'esco', { action: 'approve' }))
    expect(Object.keys(bulk.edits)).toHaveLength(2)
    expect(stagingReducer(bulk, { type: 'undo' }).edits).toEqual({})
  })

  it('clears what a save took, and keeps what was decided while it ran', async () => {
    let now = stage(EMPTY_STAGING, edit(SQL, 'esco', { action: 'approve' }))
    const dispatch = (a: StagingAction) => { now = stagingReducer(now, a) }
    const post = vi.fn(async () => {
      dispatch({ type: 'stage', edits: [edit(PYTHON, 'esco', { action: 'mark_gap' })] })
      return result()
    })
    await runSave(now, post, dispatch)
    expect(post).toHaveBeenCalledWith([expect.objectContaining({ action: 'approve' })])
    expect(Object.keys(now.edits)).toEqual([cellKey(PYTHON.unit_key, 'esco')])
    expect(now.undo).toEqual([])
  })

  it('keeps a refused row marked with the reason', () => {
    const sent = [edit(SQL, 'esco', { action: 'approve' }), edit(PYTHON, 'onet', { action: 'mark_gap' })]
    const after = stagingReducer(stage(EMPTY_STAGING, ...sent), {
      type: 'saved', sent,
      result: { unapplied: [{ unit_key: PYTHON.unit_key, suite: 'onet' }], warnings: ['row 2/onet changed since the table was loaded; decision ignored (reload and decide again)'] },
    })
    expect(after.edits).toEqual({})
    expect(after.refused).toEqual({ [cellKey(PYTHON.unit_key, 'onet')]: 'changed since the table was loaded; decision ignored (reload and decide again)' })
    // A new decision on the cell takes the mark away.
    expect(stage(after, edit(PYTHON, 'onet', { action: 'approve' })).refused).toEqual({})
  })

  it('keeps every edit when the server says a job is running', async () => {
    const staged = stage(EMPTY_STAGING, edit(SQL, 'esco', { action: 'approve' }))
    const dispatch = vi.fn()
    await expect(runSave(staged, () => Promise.reject(new ApiError(409, 'A tagging job is running.')), dispatch)).rejects.toThrow('running')
    expect(dispatch).not.toHaveBeenCalled()
  })
})

describe('the table', () => {
  it('filters like the server: verdict groups, changed by you, and the search', () => {
    const found = (filter: Parameters<typeof matches>[2], q = '', suites = ['esco', 'onet']) => rows.filter((r) => matches(r, suites, filter, q)).map((r) => r.row_id)
    expect(found('changed')).toEqual(['7'])
    expect(found('partial')).toEqual(['4'])
    expect(found('gap')).toEqual(['10', '12'])
    expect(found('gap', '', ['onet'])).toEqual([])
    expect(found('all', 'git')).toEqual(['8'])
    expect(found('all', 'design databases')).toEqual(['6']) // a tag's label
  })

  it('writes one column set per taxonomy', () => {
    const [head, first] = tableRows([SQL], ['esco'])
    expect(head).toEqual(['Row', 'Source row', 'Text', 'Context', 'ESCO Tag', 'ESCO Tag id', 'ESCO Status'])
    expect(first.slice(4)).toEqual(['SQL', 'esco:skill:sample-0001', 'Accepted'])
  })
})

describe('attached lists', () => {
  it('reads a .txt and a one-column .csv as a list, and leaves tables alone', () => {
    expect(listItems('a.txt', 'SQL\n\nPython, with pandas\nSQL\n')).toEqual(['SQL', 'Python, with pandas'])
    expect(listItems('a.csv', 'Description\n"Python, with pandas"\nSQL\n')).toEqual(['Python, with pandas', 'SQL'])
    expect(listItems('a.csv', 'ID,Description\n1,SQL\n')).toBeNull()
    expect(listItems('a.xlsx', 'x')).toBeNull()
  })

  it('uploads a list as a table the server can read', async () => {
    const own = new File(['Description\nSQL\n'], 'a.csv')
    expect(listFile(own, 'Description\nSQL\n', ['SQL'])).toBe(own)
    const made = listFile(new File([''], 'skills.txt'), 'SQL\n', ['SQL', 'say "hi"'])
    expect(made.name).toBe('skills.csv')
    expect(await made.text()).toBe('Description\r\n"SQL"\r\n"say ""hi"""\r\n')
  })
})

describe('attachInstruction', () => {
  it('reads an instruction about the attached file', () => {
    expect(attachInstruction('map these')).toBe('map')
    expect(attachInstruction('Map how these connect')).toBe('map')
    expect(attachInstruction('please connect the list.')).toBe('map')
    expect(attachInstruction('tag these')).toBe('tag')
    expect(attachInstruction('tag the file against the taxonomies')).toBe('tag')
    expect(attachInstruction('check our assumptions')).toBe('assumptions')
  })
  it('leaves ordinary messages to the chat', () => {
    for (const text of ['map Python', '/map', 'what is a chef', 'tag me later please', 'connect these: SQL, Python']) {
      expect(attachInstruction(text)).toBeNull()
    }
  })
})
