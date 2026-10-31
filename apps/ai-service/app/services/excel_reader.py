"""
Excel workbooks in a customer's OneDrive, read live for the connector tools.

Microsoft's Workbook API (live cell reads) only works for work/school
accounts, so a workbook is downloaded through Graph as the owner (their
access token comes with the connector payload) and parsed with openpyxl into
the same rows-of-strings shape the Google Sheets reader produces. One
download serves a whole answer: the bytes are memoised for a minute, so the
overview, a tab read and a search in the same reply cost one fetch.
"""
import datetime
import io
import logging
import threading
import time

import httpx
from openpyxl import load_workbook

logger = logging.getLogger(__name__)

GRAPH = "https://graph.microsoft.com/v1.0"
MAX_BYTES = 25 * 1024 * 1024
MEMO_SECONDS = 60
_OVERVIEW_ROWS = 80

_memo: dict = {}          # (drive, item, token[:24]) -> (expires_at, bytes, name)
_memo_lock = threading.Lock()


class ExcelFetchError(Exception):
    pass


def parse_ref(spreadsheet_id: str) -> tuple:
    """'excel:<driveId>:<itemId>' -> (driveId, itemId)."""
    parts = (spreadsheet_id or "").split(":", 2)
    if len(parts) != 3 or parts[0] != "excel" or not parts[1] or not parts[2]:
        raise ExcelFetchError("Invalid Excel file reference")
    return parts[1], parts[2]


def _download(drive_id: str, item_id: str, token: str) -> tuple:
    key = (drive_id, item_id, (token or "")[:24])
    now = time.monotonic()
    with _memo_lock:
        hit = _memo.get(key)
        if hit and hit[0] > now:
            return hit[1], hit[2]
    if not token:
        raise ExcelFetchError("The Microsoft account for this workbook is not connected")
    headers = {"Authorization": f"Bearer {token}"}
    with httpx.Client(timeout=60, follow_redirects=True) as client:
        meta = client.get(f"{GRAPH}/drives/{drive_id}/items/{item_id}?$select=name,size", headers=headers)
        if meta.status_code == 401:
            raise ExcelFetchError("Microsoft rejected the connection — the owner must reconnect their Microsoft account")
        if meta.status_code == 404:
            raise ExcelFetchError("The Excel file was not found in OneDrive — it may have been moved or deleted")
        if meta.status_code >= 400:
            raise ExcelFetchError(f"Microsoft Graph returned HTTP {meta.status_code} for the workbook")
        info = meta.json()
        if int(info.get("size") or 0) > MAX_BYTES:
            raise ExcelFetchError("The Excel file is too large to read (limit 25 MB)")
        # httpx drops the Authorization header when the download URL redirects
        # to another host, which is what Graph's pre-authenticated link expects.
        res = client.get(f"{GRAPH}/drives/{drive_id}/items/{item_id}/content", headers=headers)
        if res.status_code >= 400:
            raise ExcelFetchError(f"Could not download the Excel file (HTTP {res.status_code})")
        data = res.content
    if len(data) > MAX_BYTES:
        raise ExcelFetchError("The Excel file is too large to read (limit 25 MB)")
    with _memo_lock:
        _memo[key] = (now + MEMO_SECONDS, data, info.get("name") or "Workbook")
        if len(_memo) > 64:
            for k in [k for k, v in _memo.items() if v[0] <= now]:
                _memo.pop(k, None)
    return data, info.get("name") or "Workbook"


def _cell_text(v) -> str:
    if v is None:
        return ""
    if isinstance(v, bool):
        return "TRUE" if v else "FALSE"
    if isinstance(v, datetime.datetime):
        return v.date().isoformat() if (v.hour, v.minute, v.second) == (0, 0, 0) else v.isoformat(sep=" ", timespec="minutes")
    if isinstance(v, datetime.date):
        return v.isoformat()
    if isinstance(v, datetime.time):
        return v.isoformat(timespec="minutes")
    if isinstance(v, float):
        return str(int(v)) if v.is_integer() else f"{v:.10g}"
    return str(v).strip()


def _rows_of(ws, limit: int = None) -> list:
    rows = []
    for row in ws.iter_rows(values_only=True, max_row=limit):
        cells = [_cell_text(c) for c in row]
        while cells and not cells[-1]:
            cells.pop()
        rows.append(cells)
    while rows and not rows[-1]:
        rows.pop()
    return rows


def _open(data: bytes, read_only: bool = True):
    try:
        return load_workbook(io.BytesIO(data), read_only=read_only, data_only=True)
    except Exception as e:  # noqa: BLE001
        raise ExcelFetchError(f"Could not read the file as an Excel workbook ({e})")


def _visible_sheets(wb) -> list:
    return [ws for ws in wb.worksheets if getattr(ws, "sheet_state", "visible") == "visible"]


def overview(spreadsheet_id: str, token: str) -> dict:
    """{title, tabs:[{title,row_count,sample_rows}]} — the caller turns the
    sample rows into headers/layout with the same code the Sheets path uses."""
    drive_id, item_id = parse_ref(spreadsheet_id)
    data, name = _download(drive_id, item_id, token)
    wb = _open(data)
    tabs = []
    for ws in _visible_sheets(wb):
        sample = _rows_of(ws, limit=_OVERVIEW_ROWS)
        count = max(0, (ws.max_row or 0) - 1) if ws.max_row else max(0, len(sample) - 1)
        tabs.append({"title": ws.title, "row_count": count, "sample": sample})
    return {"title": name.rsplit(".", 1)[0], "tabs": tabs}


def values(spreadsheet_id: str, tab_name: str, token: str) -> list:
    drive_id, item_id = parse_ref(spreadsheet_id)
    data, _ = _download(drive_id, item_id, token)
    wb = _open(data)
    ws = next((s for s in wb.worksheets if s.title == tab_name), None)
    if ws is None:
        raise ExcelFetchError(f"Tab '{tab_name}' was not found in the workbook")
    return _rows_of(ws)
