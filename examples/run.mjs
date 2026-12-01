import { readFile } from 'node:fs/promises'
import { createJournalSimulation, monitorInvoices, invoiceCsv, simulatePeriods } from '../dist/index.js'
const load = name => readFile(new URL(`../sample-data/${name}.json`,import.meta.url),'utf8').then(JSON.parse)
const run = createJournalSimulation({companies:['FIC-A','FIC-B'],accounts:['A600','L100'],dimensions:['LAB']})
console.log(run((await load('odata')).value,['J-002']))
console.log(invoiceCsv(monitorInvoices((await load('invoices')).value)))
console.log(simulatePeriods(await load('periods'),{
  companies:['FIC-A','FIC-B','FIC-C'],period:'2026-10',module:'Accounts payable',status:'Open',access:'All',
  reason:'Fictional exception',approved:true,authorized:true
},'2026-10-26T12:00:00Z',['FIC-B']).events)
