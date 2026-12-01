import { csv } from './csv.js'
import { choice, code, currency, day, decimal, flag, InputError, minor, nonNegativeInteger, object, rows, text, unique } from './safety.js'

function line(value: unknown) {
  const row = object(value, 'journal line')
  const unit = currency(row.currency)
  const debit = minor(row.debit, unit, 'debit')
  const credit = minor(row.credit, unit, 'credit')
  if ((debit > 0n) === (credit > 0n)) throw new InputError('amounts', 'exactly one debit or credit must be positive')
  const account = code(row.account, 'account')
  const offset = code(row.offset, 'offset')
  if (account === offset) throw new InputError('offset', 'account and offset must differ')
  day(row.date)
  return { company: code(row.company, 'company'), reference: code(row.reference, 'reference'),
    account, offset, dimension: code(row.dimension, 'dimension'), date: row.date as string, unit,
    debit: decimal(debit, unit), credit: decimal(credit, unit) }
}

export function createJournalSimulation(rules: { companies: string[]; accounts: string[]; dimensions: string[] }) {
  const allowed = {
    companies: new Set(rules.companies.map(x => code(x, 'company'))),
    accounts: new Set(rules.accounts.map(x => code(x, 'account'))),
    dimensions: new Set(rules.dimensions.map(x => code(x, 'dimension'))),
  }
  const processed = new Map<string, string>()
  return (input: unknown, transientReferences: readonly string[] = []) => {
    const blocked = new Set(transientReferences.map(x => code(x, 'transient reference')))
    const parsed = rows(input, 'batch').map((item) => {
      try {
        const row = line(item)
        if (!allowed.companies.has(row.company) || !allowed.accounts.has(row.account) ||
          !allowed.accounts.has(row.offset) || !allowed.dimensions.has(row.dimension)) throw new InputError('posting rules', 'unknown company, account or dimension')
        return { row, key: row.company + '|' + row.reference, fingerprint: JSON.stringify(row) }
      } catch (error) {
        if (!(error instanceof InputError)) throw error
        return { error: error.message }
      }
    })
    const identities = new Map<string, string>()
    const conflicts = new Set<string>()
    for (const item of parsed) {
      if (!item.row) continue
      const prior = identities.get(item.key)
      if (prior !== undefined && prior !== item.fingerprint) conflicts.add(item.key)
      identities.set(item.key, item.fingerprint)
    }
    return parsed.map((item, index) => {
      if (!item.row) return { index, status: 'invalid' as const, detail: item.error }
      const { row, key, fingerprint } = item
      const previous = processed.get(key)
      if (conflicts.has(key) || (previous !== undefined && previous !== fingerprint)) return { index, key, status: 'conflict' as const }
      if (previous) return { index, key, status: 'duplicate' as const }
      if (blocked.has(row.reference)) return { index, key, status: 'retryable' as const }
      processed.set(key, fingerprint)
      return { index, key, status: 'simulated' as const, currency: row.unit, lines: [
        { account: row.account, debit: row.debit, credit: row.credit },
        { account: row.offset, debit: row.credit, credit: row.debit },
      ] }
    })
  }
}

export function monitorInvoices(input: unknown) {
  const result = rows(input, 'invoices').map((item) => {
    const row = object(item, 'invoice')
    const company = code(row.company, 'company')
    const batch = code(row.batch, 'batch')
    const unit = currency(row.currency)
    const difference = minor(row.debit, unit, 'debit') - minor(row.credit, unit, 'credit')
    const status = choice(row.status, ['Posted', 'Not posted'], 'status')
    return { company, batch, status, currency: unit, difference: decimal(difference, unit), balanced: difference === 0n }
  })
  return unique(result, row => row.company + '|' + row.batch)
}

export function invoiceCsv(result: ReturnType<typeof monitorInvoices>) {
  return csv(['Company', 'Batch', 'Status', 'Currency', 'Difference', 'Balanced'],
    result.map(row => [row.company,row.batch,row.status,row.currency,row.difference,row.balanced]))
}

const statuses = ['Open', 'On hold', 'Permanently closed'] as const
const accesses = ['All', 'None', 'User group'] as const
const modules = ['General ledger', 'Accounts payable', 'Accounts receivable', 'Project accounting'] as const
type Access = { access: typeof accesses[number]; group?: string }

function month(value: unknown) {
  if (typeof value !== 'string' || !/^\d{4}-(0[1-9]|1[0-2])$/.test(value)) throw new InputError('period', 'expected YYYY-MM')
  day(value + '-01')
  return value
}

function instant(value: unknown, field: string) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/.test(value)) throw new InputError(field, 'expected a UTC timestamp')
  day(value.slice(0, 10), field)
  const ms = Date.parse(value)
  if (!Number.isFinite(ms) || new Date(ms).toISOString() !== value.replace('Z', '.000Z')) throw new InputError(field, 'invalid timestamp')
  return ms
}

function readAccess(row: Record<string, unknown>): Access {
  const access = choice(row.access, accesses, 'access')
  return access === 'User group' ? { access, group: code(row.group, 'group') } : { access }
}

function readPeriod(item: unknown) {
  const row = object(item, 'ledger period')
  const access = object(row.moduleAccess, 'moduleAccess')
  const moduleAccess: Record<string, Access> = {}
  for (const [module, setting] of Object.entries(access)) {
    choice(module, modules, 'module')
    moduleAccess[module] = readAccess(object(setting, 'module access'))
  }
  return { company:code(row.company,'company'), period:month(row.period), status:choice(row.status,statuses,'status'),
    revision:nonNegativeInteger(row.revision,'revision'), moduleAccess }
}

type Period = ReturnType<typeof readPeriod>
type Restore = { company: string; due: number; revision: number; previous: Period }

export function simulatePeriods(source: unknown, input: unknown, now: string, unavailable: readonly string[] = []) {
  const records = unique(rows(source, 'ledger periods').map(readPeriod), r => r.company + '|' + r.period)
  const request = object(input, 'request')
  const period = month(request.period)
  const companies = unique(rows(request.companies, 'companies').map(c=>code(c,'company')), c=>c)
  if (!companies.length) throw new InputError('companies', 'choose at least one company')
  const module = choice(request.module, modules, 'module')
  const target = choice(request.status, ['Open','On hold'], 'requested status')
  const access = readAccess(request)
  const reason = text(request.reason,'reason')
  const approved = flag(request.approved,'approved')
  const authorized = flag(request.authorized,'authorized')
  const time = instant(now, 'now')
  const due = request.restoreAt === undefined ? undefined : instant(request.restoreAt, 'restoreAt')
  if (due !== undefined && due <= time) throw new InputError('restoreAt', 'must be in the future')
  const blocked = new Set(unavailable.map(c=>code(c,'unavailable company')))
  const restores: Restore[] = []
  const events = companies.map(company => {
    const index = records.findIndex(r => r.company === company && r.period === period)
    const current = records[index]
    const event = { company, period, reason, actual: current?.status ?? null }
    if (!approved || !authorized) return { ...event, outcome:'approval-required' }
    if (!current) return { ...event, outcome:'missing' }
    if (current.status === 'Permanently closed') return { ...event, outcome:'permanent-lock' }
    if (blocked.has(company)) return { ...event, outcome:'retryable' }
    const before = current.moduleAccess[module] ?? { access:'All' }
    if (current.status === target && before.access === access.access && before.group === access.group) {
      return { ...event, outcome:'no-change' }
    }
    const revision = nonNegativeInteger(current.revision + 1, 'next revision')
    records[index] = { ...current, status:target, revision, moduleAccess:{...current.moduleAccess,[module]:access} }
    if (due !== undefined) restores.push({company,due,revision,previous:current})
    return { ...event, actual:target, outcome:'simulated' }
  })
  return {records,events,restores}
}

export function restorePeriods(source: unknown, tickets: unknown, now: string) {
  const records = unique(rows(source,'ledger periods').map(readPeriod), r=>r.company+'|'+r.period)
  const time=instant(now,'now')
  const pending: Restore[]=[]
  const events=rows(tickets,'restore tickets').flatMap(item=>{
    const raw=object(item,'restore ticket')
    const previous=readPeriod(raw.previous)
    const company=code(raw.company,'company')
    const due=nonNegativeInteger(raw.due,'due')
    const revision=nonNegativeInteger(raw.revision,'revision')
    if (company!==previous.company || revision!==previous.revision+1) throw new InputError('restore ticket','inconsistent identity or revision')
    if (due>time) { pending.push({company,due,revision,previous}); return [] }
    const index=records.findIndex(r=>r.company===company && r.period===previous.period)
    const current=records[index]
    if (!current || current.revision!==revision || current.status==='Permanently closed') return [{company,outcome:'stale'}]
    records[index]={...previous,revision:nonNegativeInteger(current.revision+1,'next revision')}
    return [{company,outcome:'restored'}]
  })
  return {records,pending,events}
}
