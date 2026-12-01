# D365 finance automation implementation

## Business requirements and architecture

- Stage source journal rows with company, external reference, eligible posting
  date, account, offset, dimension and an exact currency amount. Validate the
  reference and posting allowlists. A paired preview reverses the amount onto
  the offset account. Distinguish duplicates, conflicts and retryable errors.
  Conflicting normalized inputs in the same batch are held before simulation.
- Calculate the difference between invoice-batch debit and credit per
  company and batch. An imbalance is an exception even if marked Posted.
- For period requests, require explicit authorization, a reason and approval.
  Validate module/access and require a group when requested. Preserve other
  module settings, reject permanent locks and record actual outcomes for each
  company. Temporary restoration compares the original revision against the
  current revision to avoid undoing newer changes.

## Implementation steps and limits

1. Stage the records shown in `sample-data/`, or use the matching mock
   SharePoint columns. Uniquely index natural keys at ingestion. Validate the
   incoming currency and company mapping before previewing a row.
2. Run the offline simulation and reconcile journal previews and invoices.
   Follow the [integration guide](integrations.md) to pull a candidate read
   projection separately from approval and operator execution.
3. For an adopted workflow, use durable row identity, locks, signed audit
   events and a transactionally consistent revision store. The simulator lives
   within a process and resets on restart. Dates use calendar months as
   sample period identifiers. There is no generic supported write API shown for
   ledger-calendar status or module access.

[Import general journals](https://learn.microsoft.com/en-us/dynamics365/guidance/resources/import-general-journals) ·
[LedgerJournalLine entity](https://learn.microsoft.com/en-us/dynamics365/fin-ops-core/dev-itpro/data-entities/entity-general-journal-ledgerjournalline) ·
[Mass financial period close](https://learn.microsoft.com/en-us/dynamics365/finance/general-ledger/tasks/mass-financial-period-close)
