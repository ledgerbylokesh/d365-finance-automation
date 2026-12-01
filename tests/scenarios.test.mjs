import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createJournalSimulation, monitorInvoices, invoiceCsv, simulatePeriods, restorePeriods } from '../dist/index.js'
const load=name=>JSON.parse(readFileSync(new URL(`../sample-data/${name}.json`,import.meta.url)))
const batches=load('odata').value
const journal=()=>createJournalSimulation({companies:['FIC-A','FIC-B'],accounts:['A600','L100'],dimensions:['LAB']})
test('journal validates rows and reconciles an offset without rejecting the batch',()=>{
  const run=journal()
  const [accepted,...rest]=run([batches[0],{...batches[1],debit:'3'},{...batches[1],account:'UNKNOWN'},{...batches[1],company:'UNKNOWN'},{...batches[1],dimension:'UNKNOWN'},{...batches[1],credit:'-5'}])
  assert.equal(accepted.status,'simulated')
  assert.deepEqual(accepted.lines.map(({debit,credit})=>[debit,credit]),[['110.00','0.00'],['0.00','110.00']])
  assert.ok(rest.every(x=>x.status==='invalid'))
})
test('duplicates, changed payloads, company scope and retry are deterministic',()=>{
  const run=journal()
  assert.deepEqual(run([batches[0],{...batches[0],debit:'55'}]).map(x=>x.status),['conflict','conflict'])
  assert.deepEqual(run([batches[0],{...batches[0],company:'fic-a'},batches[2]]).map(x=>x.status),['simulated','duplicate','simulated'])
  assert.equal(run([{...batches[0],debit:'55'}])[0].status,'conflict')
  assert.equal(run([batches[1]],['j-002'])[0].status,'retryable')
  assert.equal(run([batches[1]])[0].status,'simulated')
})
test('invoice monitoring surfaces imbalance and rejects duplicate batch keys',()=>{
  const batch=load('invoices').value
  const out=monitorInvoices(batch)
  assert.deepEqual(out.map(x=>[x.balanced,x.difference]),[[true,'0.00'],[false,'0.20']])
  assert.match(invoiceCsv(out), /0.20/)
  assert.throws(()=>monitorInvoices([...batch,batch[0]]),/duplicate/)
})
const periods=load('periods')
const request={companies:['FIC-A','FIC-B','FIC-C'],period:'2026-10',module:'Accounts payable',status:'Open',access:'All',reason:'Test approval',approved:true,authorized:true}
const now='2026-10-26T12:00:00Z'
const later='2026-10-27T12:00:00Z'
test('period controls enforce approval, authorization, reason, groups and permanent locks',()=>{
  const run=fields=>simulatePeriods(periods,{...request,...fields},now)
  assert.equal(run({approved:false}).events[0].outcome,'approval-required')
  assert.equal(run({authorized:false}).events[0].outcome,'approval-required')
  assert.throws(()=>run({reason:' '}),/reason/)
  assert.throws(()=>run({access:'User group'}),/group/)
  assert.throws(()=>run({companies:['FIC-A','fic-a']}),/duplicate/)
  assert.equal(run({}).events[2].outcome,'permanent-lock')
  assert.equal(run({status:'On hold'}).events[0].outcome,'no-change')
})
test('partial outcomes preserve source and temporary controls preserve newer changes',()=>{
  const run=simulatePeriods(periods,{...request,access:'User group',group:'OPS',restoreAt:later},now,['FIC-B'])
  assert.deepEqual(run.events.map(x=>[x.outcome,x.actual]),[['simulated','Open'],['retryable','On hold'],['permanent-lock','Permanently closed']])
  assert.equal(periods[0].status,'On hold')
  assert.deepEqual(run.records[0].moduleAccess['General ledger'],{access:'None'})
  assert.equal(restorePeriods(run.records,run.restores,now).pending.length,1)
  assert.equal(restorePeriods(run.records,run.restores,later).records[0].status,'On hold')
  const changed=simulatePeriods(run.records,{...request,access:'None'},now)
  assert.equal(restorePeriods(changed.records,run.restores,later).events[0].outcome,'stale')
  assert.throws(()=>simulatePeriods(periods,{...request,restoreAt:now},now), /future/)
})
