// The tag workbench's logic, with no React and no network: what a click stages, what a save
// clears, which rows a filter shows, and whether an attached file is a plain list.
import type { TagCell, TagDecision, TagDecisionResult, TagRef, TagRow, TagVerdict } from '@/api/types'
import { parseItems } from './market'
import { suiteLabel } from './suites'

// --- staged decisions ----------------------------------------------------------------------------

/** The server takes this many per save. */
export const MAX_DECISIONS = 500

export const cellKey = (unitKey: string, suite: string) => `${unitKey}|${suite}`

export interface Edit {
  decision: TagDecision
  rowId: string
  /** What the cell will say once saved. */
  status: string
  tags: TagRef[]
}

export type Choice =
  | { action: 'approve' }
  | { action: 'use_alt'; index: number }
  | { action: 'mark_gap' }
  | { action: 'use_my_tag'; tag: TagRef }
  | { action: 'search'; hint: string }

const PROPOSED: TagVerdict[] = ['accepted', 'review', 'adjacent', 'gap']

/** The decision a choice makes on one cell, or null where it does not apply. */
export function editFor(row: TagRow, suite: string, choice: Choice): Edit | null {
  const cell = row.taxonomies[suite]
  if (!cell || cell.verdict === 'n/a') return null
  const base = { unit_key: row.unit_key, suite, base_fp: cell.base_fp }
  const make = (decision: Omit<TagDecision, 'unit_key' | 'suite' | 'base_fp'>, status: string, tags: TagRef[]): Edit =>
    ({ decision: { ...base, ...decision }, rowId: row.row_id, status, tags })
  switch (choice.action) {
    case 'approve': {
      // Nothing was proposed on an error, and your own decision needs no second yes.
      if (!PROPOSED.includes(cell.verdict)) return null
      const gap = cell.verdict === 'gap' || cell.tags.length === 0
      return make({ action: 'approve' }, gap ? 'Gap (you)' : 'Accepted by you', gap ? [] : cell.tags)
    }
    case 'use_alt': {
      const alt = cell.alternatives.find((a) => a.index === choice.index)
      if (!alt) return null
      return make({ action: 'use_alt', alt_index: alt.index, alt_ids: cell.alternatives.map((a) => a.id) }, 'Changed by you', [{ id: alt.id, label: alt.label }])
    }
    case 'mark_gap':
      return cell.verdict === 'human_gap' ? null : make({ action: 'mark_gap' }, 'Gap (you)', [])
    case 'use_my_tag':
      return make({ action: 'use_my_tag', hint: choice.tag.id }, 'Changed by you', [choice.tag])
    case 'search': {
      const hint = choice.hint.trim()
      return make(hint ? { action: 'retry', hint } : { action: 'reject' }, 'Search again', cell.tags)
    }
  }
}

export interface Staging {
  /** By `cellKey`. */
  edits: Record<string, Edit>
  /** What each step replaced; a bulk accept is one step. */
  undo: Record<string, Edit | null>[]
  /** Cells whose decision the server did not take, with its reason. */
  refused: Record<string, string>
}

export const EMPTY_STAGING: Staging = { edits: {}, undo: [], refused: {} }

export type StagingAction =
  | { type: 'stage'; edits: Edit[] }
  | { type: 'undo' }
  | { type: 'saved'; sent: Edit[]; result: Pick<TagDecisionResult, 'unapplied' | 'warnings'> }

const keyOf = (e: Edit) => cellKey(e.decision.unit_key, e.decision.suite)

export function stagingReducer(s: Staging, a: StagingAction): Staging {
  if (a.type === 'stage') {
    if (!a.edits.length) return s
    const edits = { ...s.edits }
    const refused = { ...s.refused }
    const step: Record<string, Edit | null> = {}
    for (const e of a.edits) {
      const k = keyOf(e)
      step[k] = edits[k] ?? null
      edits[k] = e
      delete refused[k]
    }
    return { edits, refused, undo: [...s.undo, step] }
  }
  if (a.type === 'undo') {
    const step = s.undo.at(-1)
    if (!step) return s
    const edits = { ...s.edits }
    for (const [k, before] of Object.entries(step)) {
      if (before) edits[k] = before
      else delete edits[k]
    }
    return { ...s, edits, undo: s.undo.slice(0, -1) }
  }
  const edits = { ...s.edits }
  const refused = { ...s.refused }
  const unapplied = new Set(a.result.unapplied.map((u) => cellKey(u.unit_key, u.suite)))
  for (const e of a.sent) {
    const k = keyOf(e)
    // A decision made while the save ran stays staged.
    if (JSON.stringify(edits[k]?.decision) === JSON.stringify(e.decision)) delete edits[k]
    if (unapplied.has(k)) {
      const about = new RegExp(`^row ${e.rowId.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}/${e.decision.suite}\\b:? *`)
      const why = a.result.warnings.find((w) => about.test(w))
      refused[k] = why ? why.replace(about, '') : 'the server did not take this decision'
    } else delete refused[k]
  }
  // Saved steps cannot be undone here; make a new decision instead.
  return { edits, refused, undo: [] }
}

/** Sends what is staged (at most one request's worth). A failed request throws and clears nothing. */
export async function runSave(
  staging: Staging,
  post: (decisions: TagDecision[]) => Promise<TagDecisionResult>,
  dispatch: (a: StagingAction) => void,
): Promise<TagDecisionResult> {
  const sent = Object.values(staging.edits).slice(0, MAX_DECISIONS)
  const result = await post(sent.map((e) => e.decision))
  dispatch({ type: 'saved', sent, result })
  return result
}

// --- the table -----------------------------------------------------------------------------------

export type Filter = 'all' | 'review' | 'accepted' | 'partial' | 'gap' | 'changed'

export const FILTERS: [Filter, string][] = [
  ['all', 'All'], ['review', 'Needs review'], ['accepted', 'Accepted'], ['partial', 'Partial'], ['gap', 'Gap'], ['changed', 'Changed by you'],
]

// Mirrors VERDICT_GROUPS in TA-agents tagging/projects.py.
const GROUPS: Record<'review' | 'accepted' | 'partial' | 'gap', TagVerdict[]> = {
  accepted: ['accepted', 'human_accepted'],
  review: ['review', 'error', 'unavailable'],
  partial: ['adjacent'],
  gap: ['gap', 'human_gap'],
}

export const inFilter = (cell: TagCell, filter: Filter) =>
  filter === 'all' || (filter === 'changed' ? cell.changed_by_you : GROUPS[filter].includes(cell.verdict))

/** `suites` is the shown taxonomies: they narrow both the verdict filter and the search. */
export function matches(row: TagRow, suites: readonly string[], filter: Filter, q: string): boolean {
  const cells = suites.flatMap((s) => row.taxonomies[s] ?? [])
  if (filter !== 'all' && !cells.some((c) => inFilter(c, filter))) return false
  const needle = q.trim().toLowerCase()
  if (!needle) return true
  return [row.row_id, row.text, ...row.context, ...cells.flatMap((c) => c.tags.map((t) => t.label))].some((v) => v.toLowerCase().includes(needle))
}

export const cellStatus = (cell: TagCell) => cell.status || (cell.verdict === 'n/a' ? 'Not applicable' : cell.verdict)

/** For `toCsv`: the saved table as shown, one column set per taxonomy. */
export function tableRows(rows: readonly TagRow[], suites: readonly string[]): unknown[][] {
  const head = suites.flatMap((s) => ['Tag', 'Tag id', 'Status'].map((h) => `${suiteLabel(s)} ${h}`))
  return [
    ['Row', 'Source row', 'Text', 'Context', ...head],
    ...rows.map((r) => [
      r.row_id, r.source_row, r.text, r.context.join(' > '),
      ...suites.flatMap((s) => {
        const c = r.taxonomies[s]
        return c ? [c.tags.map((t) => t.label).join('; '), c.tags.map((t) => t.id).join('; '), cellStatus(c)] : ['', '', '']
      }),
    ]),
  ]
}

// --- the canvas tab ------------------------------------------------------------------------------

/** What the tagging artifact keeps: enough to read the project again, and what is not saved yet. */
export interface TagContext {
  projectId: string
  filename: string
  /** What `POST /v1/jobs` takes. */
  path: string
  noLlm: boolean
  rows: number
  losses: string[]
  jobId?: string
  startError?: string
  staging?: Staging
}

// --- attached files ------------------------------------------------------------------------------

/** The server's upload limit. */
export const MAX_FILE_BYTES = 10 * 1024 * 1024

/** UTF-8, else Excel's Windows default (as the server reads a CSV). */
export async function readText(file: Blob): Promise<string> {
  const bytes = await file.arrayBuffer()
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes)
  } catch {
    return new TextDecoder('windows-1252').decode(bytes)
  }
}

const HEADER = /^"?(description|text|items?|skills?|names?|titles?|learning outcomes?)"?$/i

/**
 * The lines of a list file (`.txt`, or a one-column `.csv`), or null when it is a table that only
 * tagging can read.
 */
export function listItems(name: string, text: string): string[] | null {
  const csv = /\.csv$/i.test(name)
  if (!csv && !/\.txt$/i.test(name)) return null
  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean)
  if (!csv) return parseItems(text)
  // shortcut: a cell with a line break in it reads as a table, so it goes straight to tagging.
  if (!lines.every((l) => /^"(?:[^"]|"")*"$/.test(l) || !/[",;\t]/.test(l))) return null
  const body = HEADER.test(lines[0] ?? '') ? lines.slice(1) : lines
  return parseItems(body.join('\n'), true)
}

/**
 * What to upload to tag a list. The server needs a header it knows: a `.csv` that has one goes up
 * as it is, anything else as a one-column table.
 */
export function listFile(file: File, text: string, items: readonly string[]): File {
  const first = text.replace(/^﻿/, '').split(/\r?\n/, 1)[0].trim()
  if (/\.csv$/i.test(file.name) && /^"?(description|text)"?$/i.test(first)) return file
  const body = items.map((i) => `"${i.replaceAll('"', '""')}"`).join('\r\n')
  return new File([`﻿Description\r\n${body}\r\n`], `${file.name.replace(/\.[^.]*$/, '')}.csv`, { type: 'text/csv' })
}

export type AttachAction = 'map' | 'assumptions' | 'tag'

// Only an instruction about the attached file: "map Python" is still a chat question.
const THE_FILE = String.raw`(?:\s+(?:this|these|them|it|the\s+(?:file|list|attachment)|my\s+(?:file|list)|our\s+list|how\s+(?:these|they)\s+connect|against\s+(?:the\s+)?taxonomies))*`
const PLEASE = String.raw`^\s*(?:please\s+)?`
const INSTRUCTIONS: [AttachAction, RegExp][] = [
  ['assumptions', new RegExp(`${PLEASE}(?:check|test)\\s+(?:our|my|the|these)\\s+assumptions\\s*[.!]?\\s*$`, 'i')],
  ['map', new RegExp(`${PLEASE}(?:map|connect)${THE_FILE}\\s*[.!]?\\s*$`, 'i')],
  ['tag', new RegExp(`${PLEASE}tag${THE_FILE}\\s*[.!]?\\s*$`, 'i')],
]

/** The typed words that run an attached file, or null when they are an ordinary message. */
export function attachInstruction(text: string): AttachAction | null {
  return INSTRUCTIONS.find(([, re]) => re.test(text))?.[0] ?? null
}
