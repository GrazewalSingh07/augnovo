# Research: Microsoft Excel and Word add-ons (28 Oct 2026)

How to offer "Excel connector" and "Word connector" next to the Google Sheets and
Google Docs ones, using what already exists in the codebase.

## What we have for Google, and the Microsoft equivalent

| Piece today (Google) | Microsoft equivalent |
|---|---|
| OAuth app in Google Cloud, scope `drive.file` | App registration in Microsoft Entra ID (free), **multi-tenant + personal accounts** ("Accounts in any organizational directory and personal Microsoft accounts"). Delegated Graph scopes: `Files.Read` (or `Files.Read.All`), `offline_access` for refresh tokens, `User.Read`. No per-file scope like Google's `drive.file`; the narrowest is `Files.Read`. |
| `googleOAuth.js` (auth URL, callback, token refresh, per-bot `GoogleConnection`) | Same shape with MSAL/plain OAuth 2.0 authorization-code + PKCE against `https://login.microsoftonline.com/common/oauth2/v2.0`. Store refresh token per bot connection like today (`MicrosoftConnection` model, or generalise `GoogleConnection` to `CloudConnection` with a `provider` field). |
| Google Picker (`googlePicker.ts`) | OneDrive File Picker v8. It is **not a JS SDK any more**: you open a OneDrive/SharePoint picker page in an iframe or popup, pass options, and exchange MSAL tokens with it over `postMessage`. It returns the chosen item's `driveId` + `itemId`. Works for personal and business accounts. Needs `Files.Read.All` + `Sites.Read.All` in the app registration for full browsing. |
| `googleSheets.js` (read live rows per tab for `get_connector_data`) | Two options — see Excel below. |
| `googleDocs.js` (Docs API → Markdown, indexed like an upload, re-checked every 15 min) | Download the `.docx` and convert to Markdown ourselves (see Word below). |
| Change check: Drive `modifiedTime` | Graph `driveItem.lastModifiedDateTime` / `eTag` on the item (same 15-minute poll), or Graph **delta** on the drive root + a webhook subscription for push. Delta works on personal OneDrive too; webhooks for personal OneDrive are root-only and only say "something changed", you still run delta. |

## Excel — the important finding

The Graph **Workbook API** (`/drive/items/{id}/workbook/worksheets/.../usedRange`, tables,
live cell reads) **does not work on personal OneDrive accounts**; Microsoft only
supports it on OneDrive for Business and SharePoint, and has published no plan to
change that ([Q&A](https://learn.microsoft.com/en-us/answers/questions/1691489/workbook-excel-api-for-personal-onedrive-accounts),
[Q&A 2](https://learn.microsoft.com/en-gb/answers/questions/5835926/microsoft-graph-api-workbook-paths-for-excel-store),
[Graph docs](https://learn.microsoft.com/en-us/graph/api/resources/excel?view=graph-rest-1.0)).

So, to cover both personal and work accounts with one code path:

1. Picker returns `driveId`/`itemId`.
2. At sync time (and on each answer-time read if we want "live") call
   `GET /drives/{driveId}/items/{itemId}/content` — a plain file download, allowed
   on every account type — and parse the `.xlsx` in Node with **SheetJS (`xlsx`)**
   or **exceljs** into the same `{ tab: rows[] }` structure `googleSheets.js`
   produces. The rest of the sheet pipeline (`get_connector_data` tool, tab search,
   `connectorService.payloadForBot`) is unchanged.
3. Freshness: compare `lastModifiedDateTime`/`eTag` on the 15-minute poll and
   re-download only when changed. A typical sheet is under a megabyte, so this is
   cheap. "Live at answer time" becomes "at most 15 minutes old", which matches what
   customers see for Docs today. For business accounts we can later add the
   Workbook API as a faster live path; not needed for v1.

Also supported: `.xlsm`, `.xls` (old format) through the same parse step, and
`.csv` trivially.

## Word

Graph has no content API for Word the way it has for Excel. The route is:

1. Picker → `driveId`/`itemId`.
2. `GET /drives/{driveId}/items/{itemId}/content` → `.docx` bytes.
3. Convert to Markdown in Node: **mammoth** (`.docx` → HTML, keeps headings, lists,
   tables, bold) then HTML → Markdown with **turndown**, or `docx` + a small walker.
   This slots into `storeMarkdown()` exactly where `googleDocs.js` hands over
   Markdown today, and the document is indexed like an upload (Haiku indexing
   model, same as now).
4. Re-index on change via the same `lastModifiedDateTime` poll.

Graph can also convert a `.docx` to **PDF** server-side (`/content?format=pdf`,
docx/doc/rtf/odt → pdf) ([conversion docs](https://learn.microsoft.com/en-us/archive/blogs/sharepointdevelopersupport/using-microsoft-graph-api-to-convert-the-format-of-your-documents))
— useful as a fallback for odd files, but Markdown from the `.docx` keeps structure
better and is what the indexer wants. Legacy `.doc`: ask for the PDF conversion,
then the existing PDF upload path.

## The one gate: publisher verification

For a **multi-tenant** Entra app registered after 8 Nov 2020, users in *other
organisations* cannot consent to permissions beyond basic sign-in unless the app
has a **verified publisher**; they see "unverified publisher" and most tenants block
it outright ([Microsoft](https://techcommunity.microsoft.com/blog/microsoft-entra-blog/publisher-verification-and-app-consent-policies-are-now-generally-available/1257374),
[overview](https://learn.microsoft.com/en-us/entra/identity-platform/publisher-verification-overview)).
`Files.Read` is beyond basic sign-in, so this applies to us.

What verification needs: a **Microsoft Partner Network (Partner Center) account**
with a verified Partner ID, the app's publisher domain set to `augnovo.com` (DNS
TXT record at Hostinger), and the Entra tenant linked to the Partner Center account.
It is free; allow a few days. **Personal Microsoft accounts are not affected** — the
picker and file reads work for outlook.com/hotmail users from day one. Work and
school accounts need the verification done first.

## Effort estimate

| Part | Size |
|---|---|
| Entra app registration + Partner Center verification | admin work, ~1–3 days elapsed |
| `microsoftOAuth.js` + connection model + connect/disconnect routes + account picker in the two connector modals (mirrors `GoogleAccountPicker`) | 1 day |
| OneDrive picker in the dashboard (iframe + postMessage protocol) | 0.5–1 day |
| Excel: download + SheetJS parse into the existing sheet structure, 15-min change poll | 0.5 day |
| Word: download + mammoth/turndown → Markdown into the existing docs pipeline | 0.5 day |
| Catalog: two new add-ons (`excelConnector`, `wordConnector`) or widen the existing `connectors`/`docsConnector` features to "spreadsheets"/"documents" so one add-on covers Google and Microsoft — recommended: fewer SKUs, same gates | 0.5 day |

Recommendation: **widen the existing two add-ons** (Sheets connector → "Spreadsheet
connector: Google Sheets + Excel", Docs connector → "Document connector: Google Docs
+ Word") rather than add two more. The feature keys, plan gates, Heimdall toggles and
billing stay as they are; only the connector `type` enum gains `excel` and `word`.


## Implemented (31 Oct 2026)

Built as planned, with one deliberate deviation: **no OneDrive picker dialog**. The
dashboard lists the account's recent Excel / Word files from Graph (`/me/drive/recent`
+ `/me/drive/search`) and accepts a pasted sharing link (`/shares/{u!…}/driveItem`),
which works the same for personal and work accounts and avoids the v8 picker's
per-account token audiences.

| Piece | Where |
|---|---|
| Account connection (OAuth, per bot, refresh token encrypted) | `packages/db/src/models/MicrosoftConnection.js`, `apps/backend/src/utils/microsoftOAuth.js`, `apps/backend/src/routes/microsoft.js` |
| OneDrive files (list, resolve link, metadata, download) | `apps/backend/src/utils/microsoftFiles.js` |
| Excel structure snapshot (SheetJS) | `apps/backend/src/utils/excelWorkbook.js` |
| Word → Markdown (mammoth + turndown) | `apps/backend/src/utils/wordDoc.js` |
| Connector types `excel`, `word` (create/test/sync/remove, payload to the AI service) | `apps/backend/src/services/connectorService.js`, `packages/db/src/models/Connector.js` |
| Live Excel reads at answer time (openpyxl, 60 s memo per workbook) | `apps/ai-service/app/services/excel_reader.py`, `connectors.py` (`excel:<driveId>:<itemId>` ids) |
| Dashboard: account picker, file picker, two modals, tiles, Knowledge Base rows | `apps/dashboard/src/components/modals/Microsoft*.tsx`, `AddExcelConnectorModal.tsx`, `AddWordConnectorModal.tsx`, `knowledgeSources.ts` |

Scopes requested: `offline_access openid profile email User.Read Files.Read` (override
with `MICROSOFT_SCOPES`). A work tenant that blocks user consent sends the user back
with `?microsoft=adminrequired`; the account picker then shows a copyable
admin-consent link (`/v2.0/adminconsent`, redirect `/api/microsoft/admin-consent`).

Server env to set: `MICROSOFT_CLIENT_ID`, `MICROSOFT_CLIENT_SECRET` (Entra app
registration, redirect URI `https://api.augnovo.com/api/microsoft/oauth/callback`).
Until they are set the modals show "Microsoft sign-in is not configured".

Billing: no new SKUs. Excel rides on the `connectors` add-on, Word on `docsConnector`,
so the Heimdall free-for-everyone switch and plan gates cover them unchanged.
