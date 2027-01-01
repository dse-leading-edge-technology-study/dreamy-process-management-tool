# Workspace API adapters

## 概要

This module supplies the typed HTTP and persistent IndexedDB adapters, API metadata, and React Query hooks. The public contract is [types.ts](types.ts); the application imports hooks and providers from [index.ts](index.ts).

## Configuration and providers

- Set `VITE_API_MODE` explicitly to `stub` or `http`. Selection is cached; invalid configuration throws. HTTP failures never fall back to fixtures.
- `ApiProvider` supplies API context only. Place it inside the application's `QueryClientProvider`.
- Collection queries return `{ items, nextCursor, total, calculatedAt }`. Cursors belong to their original filters, authorization scope, and sort order.
- `useSave(resource)` accepts `{ id?, input }`; updates require an optimistic `version`. `useDelete(resource)` accepts `{ id, version }`.
- Date-only values remain `yyyy-MM-dd` strings. Timestamp display belongs to the application. Preferences store independent `dateFormat` and `timeFormat` values.

## Business operations

| Operation      | Contract                                                                                                                                                           |
| -------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Scheduling     | Preview, submit, then decide. Pending changes do not alter canonical schedules. Actual/fixed exclusions are returned explicitly.                                   |
| WBS dates      | `previewWbsChange` includes optional non-date `patches` for atomic approval. Initial creation may supply dates; existing date edits cannot bypass preview.         |
| WBS policies   | Metadata supplies same/separate mode, issue choices, nullable aggregation settings, and localized warnings. Same mode projects linked process data.                |
| Generation     | `getGenerationRules(projectId, templateId)` supplies effective required-field flags. Trials return allocation results and provenance from published configuration. |
| Versions       | `finalizeVersion` creates a new configured-unit snapshot without mutating the selected snapshot or canonical plan.                                                 |
| Masters        | Draft values, headers, and schemas stay isolated until a successful trial and approval.                                                                            |
| Documents/jobs | Persisted content has explicit UTF-8/base64 encoding. Missing content cannot become a completed downloadable export by retrying.                                   |

Idempotent business commands expose `getOperationReceipt`; an accepted result may be a change, job, or finalized version. A failed or unknown response is not a success. Generic CRUD is not automatically retried.

## Process and configuration extensions

- `GET /projects?includeRisk=true` adds a read-only risk summary for each visible project. `isDelayed` in a process search means an incomplete process whose planned end precedes today in the user's time zone, after status rollup. Open alerts use `status=open`. The presentation policy changes the flag and initial status filter independently of the counts.
- `POST /workspace-search` accepts a keyword, a per-group limit and optional recent target IDs. Results contain display metadata for accessible projects, processes, attachments and resources. Both suggestions and recent items are authorized on each request.
- Process relationships support baseline, reference, derived, successor, related, upper, and lower links with authorized references and cycle checks. Key-plan projections carry explicit generated/manual provenance.
- Resource allocations retain main/sub roles, quantities, effort, rates, effective dates, units, assignees, and responsibility. Capacity uses explicitly allocated effort over effective working dates; unknown effort or units remain unknown, not zero. Counts and rates are not multiplied using invented business rules.
- Parent process progress and status are projected from children on every read using the published progress policy; they are flagged `aggregated`, removed from `editableFields`, and direct edits fail with `aggregated-field`. The rollup is computed once per project read and never persisted; `progressUnset` marks progress the policy leaves unset (shown as "—") and `manualProgress` marks the zero-weight `manual` case where progress stays editable. Project summary effort sums leaf processes only; the progress policy `missingEffort` (`exclude` by default, or `zero`) decides whether leaves without effort are excluded and reported through `missingCount`.
- Process history records actual actors, timestamps, reasons, versions, and before/after values, including deletion, restoration, and approvals.
- Actual/fixed releases follow enabled, scoped exception configuration. Ordinary approvals keep canonical data unchanged until approval; an explicitly configured direct release completes without fabricating a pending review.
- Plan drafts support isolated editing, sharing, and configured direct/approved promotion. Pending promotion freezes edits and does not report the draft as promoted.
- Master metadata supplies per-kind read/create/edit/publish capabilities, seven documented basic roles, actual user candidates, and configured exception defaults. Typed template children drive hierarchy and mapped input generation; approved resource masters publish their runtime resource metadata atomically.
- The resource entry in `GET /admin/master-definitions` includes `resourceHierarchy` and `canConfigureHierarchy`. Administrators save levels and removal, tree and move policies with `PUT /admin/resource-hierarchy` and the settings version. Level codes stay stable across renames. Machines remain available independently of the configured levels. The stub updates affected masters, drafts and runtime records in one transaction and checks project access for publication snapshots.
- Attribute definitions carry a `target` (`project` or `process`, default `process`). Project metadata returns only active project attributes; process metadata, validation, and search use only process attributes. Creating, generating, or importing a new process copies project attribute values whose `copyToProcess` is not `false` into an empty process attribute with the same ID and type when the value passes that process attribute's checks; later project edits do not propagate.
- Version approval names and times come from actual decision events. Older missing timestamps are projected only from linked approved changes, never from update times or the current clock.
- Ordinary synthetic attachment inspection begins pending and completes on a subsequent status read after 300 ms, retaining exact original bytes. `StubScenario.attachmentScan` can persist clean, pending, rejected, or failed outcomes; blocked files remain non-downloadable and scan overrides require administrator permission. This is not a production malware scanner.

## Persistence and transport boundaries

IndexedDB migrations retain authored records, pending proposals, and existing preferences. They add missing configuration metadata and documented preference defaults without repopulating operational fixtures. The work-kind name correction only replaces the exact old fixture category names and preserves authored free text. No public reset or memory fallback exists. Storage initialization and incompatible-schema failures remain errors.

Fixtures use a fixed synthetic identity. Scenario controls support tests of authorization, expiration, latency, and failures. These fixtures are not a real authentication or external-integration backend. HTTP routes mirror the versioned API and additional frontend contracts; unsupported backend responses, including HTTP 501, remain explicit errors.

## Validation

Run from `src\Web`:

```powershell
npx vitest run src\shared\api
npx vitest run --config src\shared\api\vitest.config.ts --coverage
npx eslint src\shared\api --max-warnings 0
npx tsc -p tsconfig.app.json --noEmit
```
