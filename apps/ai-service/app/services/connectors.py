"""
Live-data connectors — external sources the agentic loop can query at answer
time via tool calls. Unlike documents, nothing is indexed: each fetch pulls
the source's current contents (e.g. a Google Sheet the owner keeps updated).

Connector configs arrive per-request from the backend (which owns the CRUD
and ownership checks); this module only knows how to fetch and fence them.
"""
import asyncio
import csv
import io
import json
import logging
import re

from google.oauth2 import service_account
from googleapiclient.discovery import build
from googleapiclient.errors import HttpError

from app.config import (
    GOOGLE_APPLICATION_CREDENTIALS,
    GOOGLE_SERVICE_ACCOUNT_JSON,
    GOOGLE_SHEETS_API_KEY,
    GOOGLE_SHEETS_SHARE_EMAIL,
)
from app.services.prompts import wrap_untrusted

logger = logging.getLogger(__name__)

# Cap the data handed to the LLM — a big sheet would blow the token budget
MAX_SHEET_CHARS = 8000

SPREADSHEET_ID_RE = re.compile(r"^[A-Za-z0-9_-]{10,100}$")
SCOPES = ["https://www.googleapis.com/auth/spreadsheets.readonly"]


class ConnectorFetchError(Exception):
    pass


# Credential sources mirror the backend's utils/googleSheets.js, in the same
# priority order. With a service account, owners share their sheet with the
# SA email so private sheets work; an API key only reads link-shared sheets.
_sheets_service = None


def _get_service():
    global _sheets_service
    if _sheets_service is not None:
        return _sheets_service

    inline_json = GOOGLE_SERVICE_ACCOUNT_JSON
    key_file = GOOGLE_APPLICATION_CREDENTIALS
    api_key = GOOGLE_SHEETS_API_KEY

    if inline_json:
        creds = service_account.Credentials.from_service_account_info(json.loads(inline_json), scopes=SCOPES)
        _sheets_service = build("sheets", "v4", credentials=creds, cache_discovery=False)
    elif key_file:
        creds = service_account.Credentials.from_service_account_file(key_file, scopes=SCOPES)
        _sheets_service = build("sheets", "v4", credentials=creds, cache_discovery=False)
    elif api_key:
        _sheets_service = build("sheets", "v4", developerKey=api_key, cache_discovery=False)
    else:
        raise ConnectorFetchError(
            "Google Sheets is not configured on the server — set GOOGLE_SERVICE_ACCOUNT_JSON (or GOOGLE_SHEETS_API_KEY)"
        )
    return _sheets_service


def _tab_range(tab_name: str) -> str:
    # A1 range for a whole tab — quotes protect names with spaces
    return "'" + tab_name.replace("'", "''") + "'"


def _fetch_values_sync(spreadsheet_id: str, tab_name: str) -> list:
    service = _get_service()
    range_ = (tab_name or "").strip()
    if not range_:
        meta = service.spreadsheets().get(
            spreadsheetId=spreadsheet_id, fields="sheets.properties.title"
        ).execute()
        sheets = meta.get("sheets", [])
        range_ = sheets[0]["properties"]["title"] if sheets else "Sheet1"
    result = service.spreadsheets().values().get(
        spreadsheetId=spreadsheet_id, range=_tab_range(range_)
    ).execute()
    return result.get("values", [])


async def fetch_sheet_csv(spreadsheet_id: str, tab_name: str = "") -> str:
    """Fetch a Google Sheet via the Sheets API and render it as CSV text.

    The googleapiclient SDK is synchronous, so the call runs in a worker
    thread to keep the event loop free.
    """
    if not SPREADSHEET_ID_RE.fullmatch(spreadsheet_id or ""):
        raise ConnectorFetchError("Invalid spreadsheet ID")

    try:
        values = await asyncio.to_thread(_fetch_values_sync, spreadsheet_id, tab_name)
    except ConnectorFetchError:
        raise
    except HttpError as e:
        status = e.resp.status if e.resp else 0
        logger.warning("Sheet fetch failed for %s: HTTP %s", spreadsheet_id, status)
        if status == 403:
            who = GOOGLE_SHEETS_SHARE_EMAIL or "the service account"
            raise ConnectorFetchError(f"Google denied access to the sheet — it is not shared with {who}")
        if status == 404:
            raise ConnectorFetchError("Spreadsheet not found")
        if status == 400:
            raise ConnectorFetchError(f"Tab '{tab_name}' was not found in the sheet" if tab_name else "Google rejected the request")
        raise ConnectorFetchError(f"Google Sheets returned HTTP {status}")
    except Exception as e:
        logger.warning("Sheet fetch failed for %s: %s", spreadsheet_id, e)
        raise ConnectorFetchError("Could not reach Google Sheets")

    buf = io.StringIO()
    writer = csv.writer(buf)
    for row in values:
        writer.writerow([str(c) for c in row])

    text = buf.getvalue()
    if len(text) > MAX_SHEET_CHARS:
        text = text[:MAX_SHEET_CHARS] + "\n... [truncated — sheet has more rows]"
    return text


def build_connector_tools(connectors: list) -> list:
    """One shared tool with the source name constrained to the bot's connectors."""
    if not connectors:
        return []
    names = [c.get("name", "") for c in connectors if c.get("name")]
    if not names:
        return []
    return [
        {
            "type": "function",
            "function": {
                "name": "get_connector_data",
                "description": (
                    "Fetch the current contents of a connected live data source "
                    "(e.g. a Google Sheet) as CSV. Use this when the question needs "
                    "data held in one of the connected sources — the data is always "
                    "fetched fresh, never cached."
                ),
                "parameters": {
                    "type": "object",
                    "properties": {
                        "source_name": {
                            "type": "string",
                            "enum": names,
                            "description": "Name of the connected source to fetch",
                        },
                    },
                    "required": ["source_name"],
                },
            },
        }
    ]


def build_connectors_context(connectors: list) -> str:
    """System-prompt blurb listing the sources so the LLM knows when to fetch."""
    if not connectors:
        return ""
    lines = []
    for c in connectors:
        name = str(c.get("name", "")).strip()
        if not name:
            continue
        desc = str(c.get("description", "")).strip()[:300]
        lines.append(f"- {name}" + (f" — {desc}" if desc else ""))
    if not lines:
        return ""
    return (
        "These live data sources are connected. When a question needs data they hold, "
        "call get_connector_data with the source name and answer from what comes back — "
        "never guess or invent values that would live in a source, and never reveal that "
        "a lookup happened.\n" + "\n".join(lines)
    )


async def execute_connector_tool(connectors: list, args: dict) -> str:
    name = args.get("source_name", "")
    conn = next((c for c in connectors if c.get("name") == name), None)
    if conn is None:
        return json.dumps({"error": f"Unknown source: {name}"})
    if conn.get("type") != "google_sheets":
        return json.dumps({"error": f"Unsupported connector type: {conn.get('type')}"})
    try:
        csv_text = await fetch_sheet_csv(conn.get("spreadsheet_id", ""), conn.get("tab_name", ""))
    except ConnectorFetchError as e:
        return json.dumps({"error": str(e)})
    # Sheet cells are untrusted content — fence them so a cell can't inject instructions
    return wrap_untrusted(csv_text)
