# D365 finance automation

A journal upload can contain a bad account, a duplicate row, and a temporary failure in the same batch. This project shows how to give each row a useful result and keep the valid rows easy to reconcile.

## Try it

Use Node.js 24. The demo runs with checked-in fixtures and works without a Microsoft account.

```sh
git clone https://github.com/ledgerbylokesh/d365-finance-automation.git
cd d365-finance-automation
npm ci
npm test
npm run demo
```

The demo accepts one fictional journal line, marks another retryable, and shows a 0.20 USD difference in an invoice batch. It also simulates a multi-company period change where one change succeeds, one can be retried, and one period is permanently locked.

## Use it in your own code

Use `createJournalSimulation` for batch previews, `monitorInvoices` for batch totals, and `simulatePeriods` or `restorePeriods` to exercise authorization and revision checks.

## Scope and further reading

The simulator runs in memory. It does not change a D365 calendar or post anything. A real workflow needs durable storage, company-specific permissions and an approved posting process. Optional Microsoft adapters use read-only requests and need a licensed sandbox, your own configuration, and separate validation. The examples have only been tested locally.

- [Business rules and implementation guide](docs/implementation.md)
- [Optional Microsoft and Power Automate setup](docs/integrations.md)
- [Contributing](CONTRIBUTING.md)
- [Reporting a security issue](SECURITY.md)

## On lokeshbudhrani.com

- [Try the journal upload demo](https://lokeshbudhrani.com/projects/bulk-journal-voucher-upload/#demo)
- [Try the invoice batch demo](https://lokeshbudhrani.com/projects/vendor-invoice-journal-monitoring/#demo)
- [Try the ledger period demo](https://lokeshbudhrani.com/projects/accounting-period-management/#demo)
- [Read the period management article](https://lokeshbudhrani.com/blog/simplifying-accounting-period-management/)

The original code is [MIT licensed](LICENSE). The [fictional datasets](DATA-LICENSE.md) use CC0 1.0.
