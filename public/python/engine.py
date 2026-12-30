import io
import json
import math
import re
import time
import hashlib
import calendar
from datetime import datetime, date, timedelta
from difflib import get_close_matches

import numpy as np
import pandas as pd
from scipy import stats

try:
    from statsmodels.tsa.holtwinters import Holt
    HAS_HOLT = True
except Exception:
    HAS_HOLT = False

try:
    import openpyxl
    HAS_OPENPYXL = True
except Exception:
    HAS_OPENPYXL = False


EXPECTED_COLS = [
    "Region", "Stockist Code", "Stockist Name", "Bill No", "Date",
    "Product", "Pack", "Batch No", "Line Type", "Qty", "Free Qty",
    "Purchase Rate", "PTS", "GST %", "COGS", "Item Amount",
    "GST Amount", "Total Amount", "Profit", "Data Check"
]

NUMERIC_COLS = [
    "Qty", "Free Qty", "Purchase Rate", "PTS", "GST %",
    "COGS", "Item Amount", "GST Amount", "Total Amount", "Profit"
]

TEXT_COLS = [
    "Region", "Stockist Code", "Stockist Name", "Bill No",
    "Product", "Pack", "Batch No", "Line Type", "Data Check"
]

COL_ALIASES = {
    "region": "Region",
    "state": "Region",
    "zone": "Region",
    "stockist code": "Stockist Code",
    "party code": "Stockist Code",
    "code": "Stockist Code",
    "stockist name": "Stockist Name",
    "stockist": "Stockist Name",
    "party name": "Stockist Name",
    "bill no": "Bill No",
    "bill no.": "Bill No",
    "invoice no": "Bill No",
    "invoice no.": "Bill No",
    "date": "Date",
    "bill date": "Date",
    "invoice date": "Date",
    "product": "Product",
    "product name": "Product",
    "item": "Product",
    "item name": "Product",
    "pack": "Pack",
    "packing": "Pack",
    "pack size": "Pack",
    "batch no": "Batch No",
    "batch no.": "Batch No",
    "batch": "Batch No",
    "line type": "Line Type",
    "type": "Line Type",
    "qty": "Qty",
    "quantity": "Qty",
    "paid qty": "Qty",
    "free qty": "Free Qty",
    "free": "Free Qty",
    "scheme qty": "Free Qty",
    "purchase rate": "Purchase Rate",
    "pur rate": "Purchase Rate",
    "cost rate": "Purchase Rate",
    "rate": "Purchase Rate",
    "pts": "PTS",
    "gst %": "GST %",
    "gst%": "GST %",
    "gst pct": "GST %",
    "gst rate": "GST %",
    "cogs": "COGS",
    "item amount": "Item Amount",
    "amount": "Item Amount",
    "taxable value": "Item Amount",
    "net amount": "Item Amount",
    "gst amount": "GST Amount",
    "gst amt": "GST Amount",
    "tax amount": "GST Amount",
    "total amount": "Total Amount",
    "total": "Total Amount",
    "bill value": "Total Amount",
    "net total": "Total Amount",
    "profit": "Profit",
    "gross profit": "Profit",
    "data check": "Data Check",
    "check": "Data Check",
}

INDIA_REGION_COORDS = {
    "delhi": (28.6139, 77.2090),
    "new delhi": (28.6139, 77.2090),
    "ncr": (28.5355, 77.3910),
    "mumbai": (19.0760, 72.8777),
    "maharashtra": (19.7515, 75.7139),
    "pune": (18.5204, 73.8567),
    "gujarat": (22.2587, 71.1924),
    "ahmedabad": (23.0225, 72.5714),
    "surat": (21.1702, 72.8311),
    "vadodara": (22.3072, 73.1812),
    "rajkot": (22.3039, 70.8022),
    "rajasthan": (27.0238, 74.2179),
    "jaipur": (26.9124, 75.7873),
    "jodhpur": (26.2389, 73.0243),
    "udaipur": (24.5854, 73.7125),
    "uttar pradesh": (26.8467, 80.9462),
    "up": (26.8467, 80.9462),
    "lucknow": (26.8467, 80.9462),
    "kanpur": (26.4499, 80.3319),
    "noida": (28.5355, 77.3910),
    "varanasi": (25.3176, 82.9739),
    "agra": (27.1767, 78.0081),
    "haryana": (29.0588, 76.0856),
    "gurgaon": (28.4595, 77.0266),
    "gurugram": (28.4595, 77.0266),
    "punjab": (31.1471, 75.3412),
    "chandigarh": (30.7333, 76.7794),
    "ludhiana": (30.9010, 75.8573),
    "amritsar": (31.6340, 74.8723),
    "himachal": (31.1048, 77.1734),
    "himachal pradesh": (31.1048, 77.1734),
    "uttarakhand": (30.0668, 79.0193),
    "dehradun": (30.3165, 78.0322),
    "jammu": (32.7266, 74.8570),
    "jammu & kashmir": (33.7782, 76.5762),
    "j&k": (33.7782, 76.5762),
    "madhya pradesh": (22.9734, 78.6569),
    "mp": (22.9734, 78.6569),
    "indore": (22.7196, 75.8577),
    "bhopal": (23.2599, 77.4126),
    "chhattisgarh": (21.2787, 81.8661),
    "raipur": (21.2514, 81.6296),
    "bihar": (25.0961, 85.3131),
    "patna": (25.5941, 85.1376),
    "jharkhand": (23.6102, 85.2799),
    "ranchi": (23.3441, 85.3096),
    "west bengal": (22.9868, 87.8550),
    "kolkata": (22.5726, 88.3639),
    "odisha": (20.9517, 85.0985),
    "orissa": (20.9517, 85.0985),
    "bhubaneswar": (20.2961, 85.8245),
    "assam": (26.2006, 92.9376),
    "guwahati": (26.1445, 91.7362),
    "north east": (26.2006, 92.9376),
    "karnataka": (15.3173, 75.7139),
    "bengaluru": (12.9716, 77.5946),
    "bangalore": (12.9716, 77.5946),
    "tamil nadu": (11.1271, 78.6569),
    "chennai": (13.0827, 80.2707),
    "coimbatore": (11.0168, 76.9558),
    "madurai": (9.9252, 78.1198),
    "kerala": (10.8505, 76.2711),
    "kochi": (9.9312, 76.2673),
    "telangana": (18.1124, 79.0193),
    "hyderabad": (17.3850, 78.4867),
    "andhra pradesh": (15.9129, 79.7400),
    "vizag": (17.6868, 83.2185),
    "visakhapatnam": (17.6868, 83.2185),
    "vijayawada": (16.5062, 80.6480),
    "goa": (15.2993, 74.1240),
    "nagpur": (21.1458, 79.0882),
    "nashik": (19.9975, 73.7898),
    "north": (28.6139, 77.2090),
    "west": (19.0760, 72.8777),
    "south": (12.9716, 77.5946),
    "east": (22.5726, 88.3639),
    "central": (22.7196, 75.8577),
}

# Module-level cached state inside the Pyodide Web Worker
STATE = {
    "df_clean": None,          # Cleaned dataframe (all rows except ANTILA*)
    "df_disc_base": None,      # Discrepancy base (excludes Gift/Gifts only)
    "cleaning": None,
    "thresholds": {},
    "role_map": {},            # Line Type -> role
    "check_role_map": {},      # Data Check -> role
    "region_coords": {},       # region_lower -> (lat, lng, source)
    "issues_cache": {},        # id -> dict
    "discrepancy_cache": {},   # id -> dict
    "whitespace_cache": [],    # list of dicts
    "last_bundle": None,
}


def _safe_float(v, default=0.0):
    if v is None:
        return default
    try:
        fv = float(v)
        return default if (math.isnan(fv) or math.isinf(fv)) else round(fv, 2)
    except Exception:
        return default


def _safe_num(v, default=None):
    if v is None:
        return default
    try:
        fv = float(v)
        return default if (math.isnan(fv) or math.isinf(fv)) else float(fv)
    except Exception:
        return default


def _json_sanitize(obj):
    """Recursively convert numpy types and replace NaN/Infinity with None for strict JSON."""
    if obj is None or isinstance(obj, (str, bool)):
        return obj
    if isinstance(obj, (int, np.integer)):
        return int(obj)
    if isinstance(obj, (float, np.floating)):
        fv = float(obj)
        return None if (math.isnan(fv) or math.isinf(fv)) else fv
    if isinstance(obj, np.bool_):
        return bool(obj)
    if isinstance(obj, dict):
        return {str(k): _json_sanitize(v) for k, v in obj.items()}
    if isinstance(obj, (list, tuple, set)):
        return [_json_sanitize(v) for v in obj]
    if isinstance(obj, np.ndarray):
        return [_json_sanitize(v) for v in obj.tolist()]
    if hasattr(obj, "item") and callable(obj.item):
        try:
            return _json_sanitize(obj.item())
        except Exception:
            pass
    try:
        if pd.isna(obj):
            return None
    except Exception:
        pass
    return obj


def _dumps_safe(obj):
    return json.dumps(_json_sanitize(obj), allow_nan=False)


def _stable_id(prefix, text):
    h = hashlib.sha1(str(text).encode("utf-8")).hexdigest()[:8].upper()
    return f"{prefix}-{h}"


def _clean_text_series(s):
    return s.fillna("").astype(str).str.strip().str.replace(r"\s+", " ", regex=True)


def _norm_header(h):
    s = str(h if h is not None else "").strip().lower()
    s = re.sub(r"\s+", " ", s)
    return s


def _fy_label_for_date(d):
    if d.month >= 4:
        return f"FY {d.year}-{str(d.year + 1)[-2:]}"
    return f"FY {d.year - 1}-{str(d.year)[-2:]}"


def _quarter_for_month(m):
    if m in (4, 5, 6):
        return "Q1"
    if m in (7, 8, 9):
        return "Q2"
    if m in (10, 11, 12):
        return "Q3"
    return "Q4"


def _default_line_role(val):
    v = str(val or "").strip().lower()
    if v in ("gift", "gifts"):
        return "gift"
    if "sample" in v:
        return "sample"
    if "free" in v and "product" not in v:
        return "free-only"
    if "return" in v or "credit" in v or "cr" == v or "expiry" in v:
        return "return"
    if v in ("ok", "valid", "normal", "product", "sale", "sales", ""):
        return "sale"
    return "sale"


def _parse_dates_vectorized(series):
    # Handle Excel serial numbers, datetime objects, and DD/MM/YYYY strings
    raw = series.copy()
    result = pd.Series(pd.NaT, index=raw.index, dtype="datetime64[ns]")

    # 1. Existing datetimes / Timestamps
    is_dt = raw.map(lambda x: isinstance(x, (datetime, date, pd.Timestamp)))
    if is_dt.any():
        result.loc[is_dt] = pd.to_datetime(raw.loc[is_dt], errors="coerce")

    # 2. Numeric Excel serial dates
    remaining = result.isna() & raw.notna()
    if remaining.any():
        num = pd.to_numeric(raw.loc[remaining], errors="coerce")
        is_serial = num.notna() & (num > 20000) & (num < 80000)
        if is_serial.any():
            idx = num.loc[is_serial].index
            result.loc[idx] = pd.to_datetime("1899-12-30") + pd.to_timedelta(num.loc[is_serial], unit="D")

    # 3. String dates: try DD/MM/YYYY first, then ISO YYYY-MM-DD, then fallback
    remaining = result.isna() & raw.notna()
    if remaining.any():
        str_vals = raw.loc[remaining].astype(str).str.strip()
        iso_mask = str_vals.str.match(r"^\d{4}-\d{1,2}-\d{1,2}")
        if iso_mask.any():
            idx = str_vals.loc[iso_mask].index
            result.loc[idx] = pd.to_datetime(str_vals.loc[iso_mask], errors="coerce", format="mixed")
        non_iso = ~iso_mask
        if non_iso.any():
            idx = str_vals.loc[non_iso].index
            parsed = pd.to_datetime(str_vals.loc[non_iso], errors="coerce", dayfirst=True, format="mixed")
            result.loc[idx] = parsed

    return result


def _read_file_to_raw_df(file_bytes, file_name):
    ext = file_name.lower().rsplit(".", 1)[-1] if "." in file_name else ""
    buf = io.BytesIO(file_bytes)

    if ext == "csv":
        raw_df = pd.read_csv(buf, header=None, dtype=object)
        header_idx = _find_header_row(raw_df.head(30).values.tolist())
        headers = [str(c).strip() if c is not None and not pd.isna(c) else "" for c in raw_df.iloc[header_idx].tolist()]
        data = raw_df.iloc[header_idx + 1:].copy().reset_index(drop=True)
        data.columns = headers
        data["_excel_row"] = np.arange(header_idx + 2, header_idx + 2 + len(data))
        return data, header_idx + 1

    if ext == "xlsx":
        if not HAS_OPENPYXL:
            raise ValueError("openpyxl is not available in Python runtime.")
        wb = openpyxl.load_workbook(buf, read_only=True, data_only=True)
        ws = wb.active
        all_rows = []
        for row in ws.iter_rows(values_only=True):
            all_rows.append(list(row))
        wb.close()
        if not all_rows:
            raise ValueError("Excel workbook is empty.")
        header_idx = _find_header_row(all_rows[:30])
        headers = [str(c).strip() if c is not None else "" for c in all_rows[header_idx]]
        max_len = len(headers)
        body_rows = []
        excel_rows = []
        for i in range(header_idx + 1, len(all_rows)):
            r = all_rows[i]
            if not r or all(v is None or str(v).strip() == "" for v in r):
                continue
            padded = r[:max_len] + [None] * max(0, max_len - len(r))
            body_rows.append(padded)
            excel_rows.append(i + 1)
        data = pd.DataFrame(body_rows, columns=headers)
        data["_excel_row"] = np.array(excel_rows, dtype=np.int64)
        return data, header_idx + 1

    if ext == "xls":
        raise ValueError("Legacy binary .xls format is not supported directly in browser Python. Please save the file as .xlsx or .csv and upload again.")

    raise ValueError(f"Unsupported file format '.{ext}'. Upload .xlsx or .csv.")


def _find_header_row(sample_rows):
    best_idx = 0
    best_score = -1
    for i, row in enumerate(sample_rows):
        normed = [_norm_header(v) for v in row]
        score = sum(1 for c in normed if c in COL_ALIASES)
        if score > best_score:
            best_score = score
            best_idx = i
    if best_score < 3:
        raise ValueError("Could not locate a valid pharma sales header row. Expected columns like Region, Stockist Name, Bill No, Date, Product, Qty, PTS.")
    return best_idx


def _map_columns(raw_cols):
    rename = {}
    used_targets = set()
    extra = []
    for col in raw_cols:
        if col == "_excel_row":
            continue
        norm = _norm_header(col)
        target = COL_ALIASES.get(norm)
        if target and target not in used_targets:
            rename[col] = target
            used_targets.add(target)
        elif col:
            extra.append(col)
    missing = [c for c in EXPECTED_COLS if c not in used_targets]
    return rename, missing, extra


def load_and_clean(file_bytes, file_name, file_hash, settings_json):
    t0 = time.perf_counter()
    stages = []
    settings = json.loads(settings_json) if settings_json else {}
    thresholds = settings.get("thresholds", {})
    role_map = settings.get("roleMap", {})
    check_role_map = settings.get("checkRoleMap", {})
    custom_coords = settings.get("regionCoords", [])
    tol = float(thresholds.get("formulaToleranceInr", 1.0))

    # Stage 1: Parse file
    s1 = time.perf_counter()
    raw_df, header_row_excel = _read_file_to_raw_df(bytes(file_bytes), file_name)
    raw_count = int(len(raw_df))
    stages.append({"name": "Read workbook & detect header", "ms": round((time.perf_counter() - s1) * 1000, 1)})

    # Stage 2: Rename columns & normalize text
    s2 = time.perf_counter()
    rename_map, missing_cols, extra_cols = _map_columns(list(raw_df.columns))
    df = raw_df.rename(columns=rename_map).copy()
    for col in EXPECTED_COLS:
        if col not in df.columns:
            df[col] = "" if col in TEXT_COLS or col == "Date" else np.nan

    for col in TEXT_COLS:
        df[col] = _clean_text_series(df[col])

    # Drop completely empty rows
    non_empty_mask = (df["Stockist Name"] != "") | (df["Product"] != "") | (df["Bill No"] != "")
    df = df.loc[non_empty_mask].copy()

    # NON-NEGOTIABLE: Remove every row whose Stockist Name (trimmed, any case) starts with ANTILA BEFORE anything else
    antila_mask = df["Stockist Name"].str.upper().str.startswith("ANTILA")
    antila_removed = int(antila_mask.sum())
    df = df.loc[~antila_mask].copy().reset_index(drop=True)

    # Parse dates & numerics
    df["_date"] = _parse_dates_vectorized(df["Date"])
    df["Date_Str"] = df["_date"].dt.strftime("%Y-%m-%d").fillna("")
    df["_month"] = df["_date"].dt.strftime("%Y-%m").fillna("Unknown")
    df["_quarter"] = df["_date"].dt.month.map(lambda m: _quarter_for_month(int(m)) if pd.notna(m) else "Unknown")
    df["_day"] = df["_date"].dt.day.fillna(0).astype(int)

    for col in NUMERIC_COLS:
        df[col] = pd.to_numeric(df[col], errors="coerce")

    df["SKU"] = np.where(df["Pack"] != "", df["Product"] + " | " + df["Pack"], df["Product"])
    stages.append({"name": "Clean text, remove ANTILA & parse dates", "ms": round((time.perf_counter() - s2) * 1000, 1)})

    # Stage 3: Formula validation (flag mismatches, NEVER overwrite)
    s3 = time.perf_counter()
    qty = df["Qty"].fillna(0.0)
    free_qty = df["Free Qty"].fillna(0.0)
    pr = df["Purchase Rate"].fillna(0.0)
    pts = df["PTS"].fillna(0.0)
    gst_pct = df["GST %"].fillna(0.0)
    cogs = df["COGS"].fillna(0.0)
    item_amt = df["Item Amount"].fillna(0.0)
    gst_amt = df["GST Amount"].fillna(0.0)
    tot_amt = df["Total Amount"].fillna(0.0)
    profit = df["Profit"].fillna(0.0)

    exp_item = qty * pts
    exp_cogs = (qty + free_qty) * pr
    exp_profit = item_amt - cogs
    exp_gst = item_amt * gst_pct / 100.0
    exp_total = item_amt + gst_amt

    df["_mm_item"] = (item_amt - exp_item).abs() > tol
    df["_mm_cogs"] = (cogs - exp_cogs).abs() > tol
    df["_mm_profit"] = (profit - exp_profit).abs() > tol
    df["_mm_gst"] = (gst_amt - exp_gst).abs() > tol
    df["_mm_total"] = (tot_amt - exp_total).abs() > tol
    df["_formula_mismatch"] = df["_mm_item"] | df["_mm_cogs"] | df["_mm_profit"] | df["_mm_gst"] | df["_mm_total"]
    formula_mismatch_count = int(df["_formula_mismatch"].sum())

    # Identify Line Type & Data Check roles
    lt_counts = df["Line Type"].replace("", "(Blank)").value_counts()
    line_types_found = []
    resolved_role_map = {}
    for val, cnt in lt_counts.items():
        default_role = _default_line_role("" if val == "(Blank)" else val)
        assigned = role_map.get(val, default_role)
        resolved_role_map[val] = assigned
        line_types_found.append({"value": str(val), "count": int(cnt), "defaultRole": assigned})

    dc_counts = df["Data Check"].replace("", "(Blank)").value_counts()
    data_checks_found = []
    resolved_check_map = {}
    for val, cnt in dc_counts.items():
        assigned = check_role_map.get(val, "sale")
        resolved_check_map[val] = assigned
        data_checks_found.append({"value": str(val), "count": int(cnt), "defaultRole": assigned})

    lt_norm = df["Line Type"].replace("", "(Blank)")
    df["_role"] = lt_norm.map(resolved_role_map).fillna("sale")
    # Negative quantity always counts as return
    df.loc[df["Qty"].fillna(0) < 0, "_role"] = "return"
    # Detect free-only line (paid qty == 0 and free qty > 0)
    free_only_mask = (df["Qty"].fillna(0) == 0) & (df["Free Qty"].fillna(0) > 0) & (df["_role"] == "sale")
    df.loc[free_only_mask, "_role"] = "free-only"

    # Compute scheme cost vectorized
    df["_scheme_cost"] = free_qty * pr

    # Date span & MTD detection
    valid_dates = df["_date"].dropna()
    if len(valid_dates) > 0:
        d_min = valid_dates.min().date()
        d_max = valid_dates.max().date()
    else:
        d_min = date.today()
        d_max = date.today()

    today_str = d_max.isoformat()
    fy_label = _fy_label_for_date(d_max)
    all_months = sorted([m for m in df["_month"].unique().tolist() if m != "Unknown"])
    last_dim = calendar.monthrange(d_max.year, d_max.month)[1]
    latest_month = d_max.strftime("%Y-%m")
    if d_max.day < last_dim and latest_month in all_months:
        mtd_month = latest_month
        mtd_days_elapsed = d_max.day
        complete_months = [m for m in all_months if m != latest_month]
    else:
        mtd_month = None
        mtd_days_elapsed = last_dim
        complete_months = all_months

    # Save region coordinates map (builtin + custom overrides)
    coords = {}
    for k, (la, ln) in INDIA_REGION_COORDS.items():
        coords[k] = (la, ln, "builtin")
    for item in custom_coords:
        reg_key = str(item.get("region", "")).strip().lower()
        lat = _safe_num(item.get("lat"))
        lng = _safe_num(item.get("lng"))
        if reg_key and lat is not None and lng is not None:
            coords[reg_key] = (lat, lng, "custom")

    STATE["df_clean"] = df
    # Discrepancy base excludes Gift / Gifts ONLY
    gift_mask = df["Line Type"].str.strip().str.lower().isin(["gift", "gifts"])
    STATE["df_disc_base"] = df.loc[~gift_mask].copy().reset_index(drop=True)
    STATE["skipped_gift_rows"] = int(gift_mask.sum())
    STATE["thresholds"] = thresholds
    STATE["role_map"] = resolved_role_map
    STATE["check_role_map"] = resolved_check_map
    STATE["region_coords"] = coords

    cleaning = {
        "fileName": file_name,
        "fileHash": file_hash,
        "settingsHash": _stable_id("SET", json.dumps(settings, sort_keys=True)),
        "headerRowExcel": int(header_row_excel),
        "rawRows": raw_count,
        "antilaRemoved": antila_removed,
        "cleanRows": int(len(df)),
        "missingColumns": missing_cols,
        "extraColumns": extra_cols,
        "dateMin": d_min.isoformat(),
        "dateMax": d_max.isoformat(),
        "todayDate": today_str,
        "fyLabel": fy_label,
        "completeMonths": complete_months,
        "mtdMonth": mtd_month,
        "mtdDaysElapsed": int(mtd_days_elapsed),
        "mtdDaysInMonth": int(last_dim),
        "lineTypesFound": line_types_found,
        "dataChecksFound": data_checks_found,
        "formulaMismatchCount": formula_mismatch_count,
        "processingMs": 0.0,
        "stages": stages,
    }
    stages.append({"name": "Validate formulas & classify line types", "ms": round((time.perf_counter() - s3) * 1000, 1)})
    cleaning["processingMs"] = round((time.perf_counter() - t0) * 1000, 1)
    STATE["cleaning"] = cleaning

    return _dumps_safe(build_dashboard_bundle(json.dumps({}), settings_json))


def _apply_filters(df, filters):
    if not filters:
        return df
    out = df
    period = filters.get("period", "ALL")
    if period and period != "ALL":
        if re.match(r"^\d{4}-\d{2}$", period):
            out = out.loc[out["_month"] == period]
        elif period in ("Q1", "Q2", "Q3", "Q4"):
            out = out.loc[out["_quarter"] == period]
    for fkey, col in [
        ("region", "Region"),
        ("stockist", "Stockist Name"),
        ("product", "Product"),
        ("pack", "Pack"),
        ("lineType", "Line Type"),
    ]:
        val = filters.get(fkey, "ALL")
        if val and val != "ALL":
            if fkey == "lineType" and val == "(Blank)":
                out = out.loc[out[col] == ""]
            else:
                out = out.loc[out[col] == val]
    return out


def _active_sales_df(df):
    # Exclude pure gift/sample/ignore rows from core commercial sales metrics while keeping sale, free-only, return
    return df.loc[df["_role"].isin(["sale", "free-only", "return"])].copy()


def _month_days_info(m_str, cleaning):
    if m_str == cleaning.get("mtdMonth"):
        return cleaning["mtdDaysElapsed"], cleaning["mtdDaysInMonth"], True
    try:
        y, m = int(m_str[:4]), int(m_str[5:7])
        dim = calendar.monthrange(y, m)[1]
        return dim, dim, False
    except Exception:
        return 30, 30, False


def _month_label(m_str):
    try:
        return datetime.strptime(m_str + "-01", "%Y-%m-%d").strftime("%b %y")
    except Exception:
        return m_str


def _compute_monthly_table(df_sales, cleaning):
    if len(df_sales) == 0:
        return []
    valid = df_sales.loc[df_sales["_month"] != "Unknown"]
    if len(valid) == 0:
        return []
    g = valid.groupby("_month", sort=True).agg(
        sales=("Item Amount", "sum"),
        grossProfit=("Profit", "sum"),
        cogs=("COGS", "sum"),
        gst=("GST Amount", "sum"),
        billed=("Total Amount", "sum"),
        qty=("Qty", "sum"),
        freeQty=("Free Qty", "sum"),
        schemeCost=("_scheme_cost", "sum"),
        bills=("Bill No", "nunique"),
        stockists=("Stockist Name", "nunique"),
        skus=("SKU", "nunique"),
    ).reset_index()

    rows = []
    for rec in g.to_dict("records"):
        m = rec["_month"]
        days, dim, is_mtd = _month_days_info(m, cleaning)
        sales = float(rec["sales"] or 0.0)
        gp = float(rec["grossProfit"] or 0.0)
        qty = float(rec["qty"] or 0.0)
        free_q = float(rec["freeQty"] or 0.0)
        q_lbl = _quarter_for_month(int(m[5:7])) if len(m) == 7 else "Q1"
        rows.append({
            "month": m,
            "label": _month_label(m) + (" MTD" if is_mtd else ""),
            "quarter": q_lbl,
            "isMtd": bool(is_mtd),
            "days": int(days),
            "daysInMonth": int(dim),
            "sales": round(sales, 2),
            "dailySales": round(sales / max(days, 1), 2),
            "grossProfit": round(gp, 2),
            "dailyProfit": round(gp / max(days, 1), 2),
            "cogs": round(float(rec["cogs"] or 0.0), 2),
            "gst": round(float(rec["gst"] or 0.0), 2),
            "billed": round(float(rec["billed"] or 0.0), 2),
            "qty": round(qty, 2),
            "freeQty": round(free_q, 2),
            "schemeCost": round(float(rec["schemeCost"] or 0.0), 2),
            "schemeRatioPct": round((free_q / qty * 100.0) if qty > 0 else 0.0, 2),
            "marginPct": round((gp / sales * 100.0) if sales != 0 else 0.0, 2),
            "bills": int(rec["bills"] or 0),
            "stockists": int(rec["stockists"] or 0),
            "skus": int(rec["skus"] or 0),
        })
    return rows


def _compute_quarterly_table(monthly):
    if not monthly:
        return []
    qmap = {}
    for r in monthly:
        q = r["quarter"]
        if q not in qmap:
            qmap[q] = {
                "month": q, "label": q, "quarter": q, "isMtd": False,
                "days": 0, "daysInMonth": 0, "sales": 0.0, "grossProfit": 0.0,
                "cogs": 0.0, "gst": 0.0, "billed": 0.0, "qty": 0.0, "freeQty": 0.0,
                "schemeCost": 0.0, "bills": 0, "stockists": 0, "skus": 0,
            }
        tgt = qmap[q]
        tgt["isMtd"] = tgt["isMtd"] or r["isMtd"]
        for k in ("days", "daysInMonth", "sales", "grossProfit", "cogs", "gst", "billed", "qty", "freeQty", "schemeCost", "bills"):
            tgt[k] += r[k]
        tgt["stockists"] = max(tgt["stockists"], r["stockists"])
        tgt["skus"] = max(tgt["skus"], r["skus"])
    out = []
    for q in ["Q1", "Q2", "Q3", "Q4"]:
        if q in qmap:
            t = qmap[q]
            t["dailySales"] = round(t["sales"] / max(t["days"], 1), 2)
            t["dailyProfit"] = round(t["grossProfit"] / max(t["days"], 1), 2)
            t["schemeRatioPct"] = round((t["freeQty"] / t["qty"] * 100.0) if t["qty"] > 0 else 0.0, 2)
            t["marginPct"] = round((t["grossProfit"] / t["sales"] * 100.0) if t["sales"] != 0 else 0.0, 2)
            for k in ("sales", "grossProfit", "cogs", "gst", "billed", "qty", "freeQty", "schemeCost"):
                t[k] = round(t[k], 2)
            out.append(t)
    return out


def _wape(actuals, preds):
    denom = float(np.sum(np.abs(actuals)))
    if denom == 0:
        return 999.0
    return float(np.sum(np.abs(actuals - preds)) / denom * 100.0)


def _croston_forecast(y, alpha=0.3):
    pos_idx = np.where(y > 0)[0]
    if len(pos_idx) == 0:
        return 0.0
    z = float(y[pos_idx[0]])
    p = float(pos_idx[0] + 1)
    prev = pos_idx[0]
    for idx in pos_idx[1:]:
        interval = float(idx - prev)
        z = alpha * float(y[idx]) + (1 - alpha) * z
        p = alpha * interval + (1 - alpha) * p
        prev = idx
    return z / max(p, 1.0)


def _fit_forecast(monthly_rows, target_val=0.0):
    complete = [r for r in monthly_rows if not r["isMtd"]]
    mtd = [r for r in monthly_rows if r["isMtd"]]
    n = len(complete)
    season_note = "No seasonality claim: fewer than 24 complete months of data."

    if n == 0 and not mtd:
        return {
            "status": "insufficient",
            "label": "Insufficient data",
            "reason": "No dated sales rows found to project future months.",
            "model": "None",
            "completeMonthsCount": 0,
            "wapePct": None,
            "confidence": "Not a forecast",
            "seasonalityNote": season_note,
            "nextMonthPoint": None, "nextMonthLow": None, "nextMonthHigh": None,
            "quarterPoint": None, "yearEndPoint": None, "yearEndLow": None, "yearEndHigh": None,
            "monthlySeries": [], "modelScores": [],
            "targetProbabilityPct": None, "targetValue": target_val if target_val > 0 else None,
        }

    # Build monthly series base
    series = []
    for r in monthly_rows:
        series.append({"month": r["label"], "actual": r["sales"], "forecast": None, "low": None, "high": None})

    # Remaining months in FY (April-March)
    last_m_str = monthly_rows[-1]["month"]
    try:
        ly, lm = int(last_m_str[:4]), int(last_m_str[5:7])
        rem_fy_months = (3 - lm) % 12  # Apr->11, Oct->5, Mar->0
        if lm == 3:
            rem_fy_months = 0
    except Exception:
        rem_fy_months = 3

    if n < 2:
        # Run-rate only, labelled not a forecast
        base_r = mtd[0] if mtd else complete[0]
        run_rate_month = base_r["dailySales"] * 30.0
        cum_sales = sum(r["sales"] for r in monthly_rows)
        rem_mtd_days = max(0, base_r["daysInMonth"] - base_r["days"]) if mtd else 0
        rem_mtd_proj = base_r["dailySales"] * rem_mtd_days
        ye = cum_sales + rem_mtd_proj + run_rate_month * rem_fy_months
        return {
            "status": "run_rate",
            "label": "Run-rate only (not a forecast)",
            "reason": f"Only {n} complete month(s) available; minimum 2 complete months required for WMA and 4 for backtested forecasting.",
            "model": "Daily run-rate extrapolation",
            "completeMonthsCount": n,
            "wapePct": None,
            "confidence": "Not a forecast",
            "seasonalityNote": season_note,
            "nextMonthPoint": round(run_rate_month, 2),
            "nextMonthLow": round(run_rate_month * 0.85, 2),
            "nextMonthHigh": round(run_rate_month * 1.15, 2),
            "quarterPoint": round(run_rate_month * 3, 2),
            "yearEndPoint": round(ye, 2),
            "yearEndLow": round(ye * 0.85, 2),
            "yearEndHigh": round(ye * 1.15, 2),
            "monthlySeries": series + [{"month": "Next (RR)", "actual": None, "forecast": round(run_rate_month, 2), "low": round(run_rate_month * 0.85, 2), "high": round(run_rate_month * 1.15, 2)}],
            "modelScores": [],
            "targetProbabilityPct": None,
            "targetValue": target_val if target_val > 0 else None,
        }

    y = np.array([r["sales"] for r in complete], dtype=float)
    cum_complete = float(np.sum(y))
    mtd_proj = mtd[0]["dailySales"] * mtd[0]["daysInMonth"] if mtd else 0.0

    def _pred_ma(arr):
        k = min(3, len(arr))
        return float(np.mean(arr[-k:]))

    def _pred_wma(arr):
        k = min(3, len(arr))
        w = np.arange(1, k + 1, dtype=float)
        return float(np.sum(arr[-k:] * w) / np.sum(w))

    def _pred_theil(arr):
        if len(arr) < 2:
            return float(arr[-1])
        x = np.arange(len(arr), dtype=float)
        res = stats.theilslopes(arr, x)
        return max(0.0, float(res.intercept + res.slope * len(arr)))

    def _pred_holt(arr):
        if not HAS_HOLT or len(arr) < 3:
            return _pred_wma(arr)
        try:
            fit = Holt(arr, initialization_method="estimated").fit(optimized=True)
            return max(0.0, float(fit.forecast(1)[0]))
        except Exception:
            return _pred_wma(arr)

    if n in (2, 3):
        pt = _pred_wma(y)
        std_r = float(np.std(y)) if len(y) > 1 else pt * 0.15
        low = max(0.0, pt - 1.28 * std_r)
        high = pt + 1.28 * std_r
        ye = cum_complete + mtd_proj + pt * rem_fy_months
        series.append({"month": "Next", "actual": None, "forecast": round(pt, 2), "low": round(low, 2), "high": round(high, 2)})
        return {
            "status": "wma",
            "label": "Weighted Moving Average (2–3 complete months)",
            "reason": f"{n} complete months available; using weighted moving average until 4+ months allow rolling backtest.",
            "model": "Weighted Moving Average",
            "completeMonthsCount": n,
            "wapePct": None,
            "confidence": "Low",
            "seasonalityNote": season_note,
            "nextMonthPoint": round(pt, 2),
            "nextMonthLow": round(low, 2),
            "nextMonthHigh": round(high, 2),
            "quarterPoint": round(pt * 3, 2),
            "yearEndPoint": round(ye, 2),
            "yearEndLow": round(max(0.0, ye - 1.28 * std_r * math.sqrt(max(rem_fy_months, 1))), 2),
            "yearEndHigh": round(ye + 1.28 * std_r * math.sqrt(max(rem_fy_months, 1)), 2),
            "monthlySeries": series,
            "modelScores": [],
            "targetProbabilityPct": None,
            "targetValue": target_val if target_val > 0 else None,
        }

    # 4+ complete months: rolling backtest comparing MA, Holt, Theil-Sen, Croston
    candidates = {
        "Moving Average": _pred_ma,
        "Holt Trend": _pred_holt,
        "Theil-Sen Trend": _pred_theil,
        "Croston (Intermittent)": _croston_forecast,
    }
    scores = []
    residuals_map = {}
    for m_name, fn in candidates.items():
        actuals = []
        preds = []
        for idx in range(2, n):
            actuals.append(y[idx])
            preds.append(fn(y[:idx]))
        a_arr = np.array(actuals, dtype=float)
        p_arr = np.array(preds, dtype=float)
        sc = _wape(a_arr, p_arr)
        scores.append({"model": m_name, "wapePct": round(sc, 2)})
        residuals_map[m_name] = a_arr - p_arr

    scores.sort(key=lambda x: x["wapePct"])
    best = scores[0]
    best_name = best["model"]
    best_fn = candidates[best_name]
    best_wape = best["wapePct"]
    resids = residuals_map[best_name]

    pt = max(0.0, best_fn(y))
    # Bootstrap uncertainty band (deterministic seed)
    rng = np.random.default_rng(42)
    boot_samples = rng.choice(resids, size=500, replace=True) + pt
    boot_samples = np.maximum(0.0, boot_samples)
    low = float(np.percentile(boot_samples, 10))
    high = float(np.percentile(boot_samples, 90))

    # Multi-step year-end projection
    future_pts = []
    hist = y.copy()
    for _ in range(max(1, rem_fy_months)):
        nxt = max(0.0, best_fn(hist))
        future_pts.append(nxt)
        hist = np.append(hist, nxt)
    ye_sum_future = float(sum(future_pts[:rem_fy_months]))
    ye = cum_complete + mtd_proj + ye_sum_future
    resid_scale = float(np.std(resids)) if len(resids) > 1 else pt * 0.12
    ye_low = max(0.0, ye - 1.28 * resid_scale * math.sqrt(max(rem_fy_months, 1)))
    ye_high = ye + 1.28 * resid_scale * math.sqrt(max(rem_fy_months, 1))

    target_prob = None
    if target_val and target_val > 0:
        sim_ye = np.full(1000, cum_complete + mtd_proj)
        for step_idx in range(rem_fy_months):
            sim_ye += np.maximum(0.0, future_pts[step_idx] + rng.choice(resids, size=1000, replace=True))
        target_prob = round(float(np.mean(sim_ye >= target_val) * 100.0), 1)

    conf = "High" if best_wape < 12 else ("Medium" if best_wape < 25 else "Low")
    series.append({"month": "Next (Fcst)", "actual": None, "forecast": round(pt, 2), "low": round(low, 2), "high": round(high, 2)})

    return {
        "status": "backtest",
        "label": f"Best backtest model: {best_name}",
        "reason": f"Selected via rolling backtest across {n} complete months (lowest WAPE: {best_wape:.1f}%).",
        "model": best_name,
        "completeMonthsCount": n,
        "wapePct": best_wape,
        "confidence": conf,
        "seasonalityNote": season_note,
        "nextMonthPoint": round(pt, 2),
        "nextMonthLow": round(low, 2),
        "nextMonthHigh": round(high, 2),
        "quarterPoint": round(pt * 3, 2),
        "yearEndPoint": round(ye, 2),
        "yearEndLow": round(ye_low, 2),
        "yearEndHigh": round(ye_high, 2),
        "monthlySeries": series,
        "modelScores": scores,
        "targetProbabilityPct": target_prob,
        "targetValue": target_val if target_val > 0 else None,
    }


def _compute_kpis(df_sales, monthly, cleaning):
    if len(df_sales) == 0:
        return {
            "netSales": 0, "billedValue": 0, "gstAmount": 0, "cogs": 0,
            "grossProfit": 0, "marginPct": 0, "paidQty": 0, "freeQty": 0,
            "schemeRatioPct": 0, "schemeCost": 0, "earningPerUnit": 0,
            "bills": 0, "avgBillValue": 0, "linesPerBill": 0,
            "activeStockists": 0, "newStockists": 0, "repeatRatePct": 0, "activeSkus": 0,
            "deltas": {}, "deltaLabel": "Insufficient data", "sparklines": {},
        }

    net_sales = float(df_sales["Item Amount"].sum())
    billed = float(df_sales["Total Amount"].sum())
    gst = float(df_sales["GST Amount"].sum())
    cogs = float(df_sales["COGS"].sum())
    gp = float(df_sales["Profit"].sum())
    qty = float(df_sales["Qty"].sum())
    free_q = float(df_sales["Free Qty"].sum())
    scheme_cost = float(df_sales["_scheme_cost"].sum())
    bills = int(df_sales["Bill No"].nunique())
    lines = int(len(df_sales))
    active_stockists = int(df_sales["Stockist Name"].nunique())
    active_skus = int(df_sales["SKU"].nunique())

    # Repeat stockist rate (>= 2 bills)
    st_bills = df_sales.groupby("Stockist Name")["Bill No"].nunique()
    repeat_cnt = int((st_bills >= 2).sum())
    repeat_rate = (repeat_cnt / active_stockists * 100.0) if active_stockists > 0 else 0.0

    # New stockists in latest month
    latest_m = monthly[-1]["month"] if monthly else None
    new_stockists = 0
    if latest_m:
        first_m = df_sales.groupby("Stockist Name")["_month"].min()
        new_stockists = int((first_m == latest_m).sum())

    # Deltas (compare last 2 months; if last month is MTD compare daily rate!)
    deltas = {}
    delta_label = "Need 2+ months for trend delta"
    if len(monthly) >= 2:
        curr = monthly[-1]
        prev = monthly[-2]
        use_daily = curr["isMtd"] or prev["isMtd"]
        delta_label = f"{curr['label']} vs {prev['label']}" + (" (per-day rate)" if use_daily else "")
        def _pct(a, b):
            return round((a - b) / abs(b) * 100.0, 1) if b not in (0, None) else None
        deltas["netSales"] = _pct(curr["dailySales"] if use_daily else curr["sales"], prev["dailySales"] if use_daily else prev["sales"])
        deltas["grossProfit"] = _pct(curr["dailyProfit"] if use_daily else curr["grossProfit"], prev["dailyProfit"] if use_daily else prev["grossProfit"])
        deltas["marginPct"] = round(curr["marginPct"] - prev["marginPct"], 1)
        deltas["paidQty"] = _pct(curr["qty"] / max(curr["days"], 1) if use_daily else curr["qty"], prev["qty"] / max(prev["days"], 1) if use_daily else prev["qty"])
        deltas["freeQty"] = _pct(curr["freeQty"] / max(curr["days"], 1) if use_daily else curr["freeQty"], prev["freeQty"] / max(prev["days"], 1) if use_daily else prev["freeQty"])
        deltas["schemeRatioPct"] = round(curr["schemeRatioPct"] - prev["schemeRatioPct"], 1)
        deltas["schemeCost"] = _pct(curr["schemeCost"], prev["schemeCost"])
        deltas["bills"] = _pct(curr["bills"] / max(curr["days"], 1) if use_daily else curr["bills"], prev["bills"] / max(prev["days"], 1) if use_daily else prev["bills"])
        deltas["activeStockists"] = _pct(curr["stockists"], prev["stockists"])
        deltas["activeSkus"] = _pct(curr["skus"], prev["skus"])

    sparklines = {
        "netSales": [r["dailySales"] if r["isMtd"] else r["sales"] for r in monthly],
        "grossProfit": [r["dailyProfit"] if r["isMtd"] else r["grossProfit"] for r in monthly],
        "marginPct": [r["marginPct"] for r in monthly],
        "paidQty": [r["qty"] for r in monthly],
        "freeQty": [r["freeQty"] for r in monthly],
        "schemeRatioPct": [r["schemeRatioPct"] for r in monthly],
        "schemeCost": [r["schemeCost"] for r in monthly],
        "bills": [r["bills"] for r in monthly],
        "activeStockists": [r["stockists"] for r in monthly],
        "activeSkus": [r["skus"] for r in monthly],
    }

    return {
        "netSales": round(net_sales, 2),
        "billedValue": round(billed, 2),
        "gstAmount": round(gst, 2),
        "cogs": round(cogs, 2),
        "grossProfit": round(gp, 2),
        "marginPct": round((gp / net_sales * 100.0) if net_sales != 0 else 0.0, 2),
        "paidQty": round(qty, 2),
        "freeQty": round(free_q, 2),
        "schemeRatioPct": round((free_q / qty * 100.0) if qty > 0 else 0.0, 2),
        "schemeCost": round(scheme_cost, 2),
        "earningPerUnit": round((gp / qty) if qty > 0 else 0.0, 2),
        "bills": bills,
        "avgBillValue": round((net_sales / bills) if bills > 0 else 0.0, 2),
        "linesPerBill": round((lines / bills) if bills > 0 else 0.0, 2),
        "activeStockists": active_stockists,
        "newStockists": new_stockists,
        "repeatRatePct": round(repeat_rate, 1),
        "activeSkus": active_skus,
        "deltas": deltas,
        "deltaLabel": delta_label,
        "sparklines": sparklines,
    }


def _compute_regions(df_sales, monthly, coords_map):
    if len(df_sales) == 0:
        return [], {"regions": [], "skus": [], "matrix": []}
    total_sales = float(df_sales["Item Amount"].sum()) or 1.0
    g = df_sales.groupby("Region", sort=False).agg(
        sales=("Item Amount", "sum"),
        grossProfit=("Profit", "sum"),
        qty=("Qty", "sum"),
        freeQty=("Free Qty", "sum"),
        schemeCost=("_scheme_cost", "sum"),
        bills=("Bill No", "nunique"),
        stockists=("Stockist Name", "nunique"),
        skuCount=("SKU", "nunique"),
    ).reset_index().sort_values("sales", ascending=False)

    # Growth comparing last 2 months using per-day rate if MTD
    growth_map = {}
    if len(monthly) >= 2:
        m_prev, m_curr = monthly[-2], monthly[-1]
        rm = df_sales.loc[df_sales["_month"].isin([m_prev["month"], m_curr["month"]])].groupby(["Region", "_month"])["Item Amount"].sum().unstack(fill_value=0.0)
        for reg in rm.index:
            pv = float(rm.loc[reg, m_prev["month"]]) / max(m_prev["days"], 1) if m_prev["month"] in rm.columns else 0.0
            cv = float(rm.loc[reg, m_curr["month"]]) / max(m_curr["days"], 1) if m_curr["month"] in rm.columns else 0.0
            growth_map[reg] = round((cv - pv) / abs(pv) * 100.0, 1) if pv > 0 else None

    regions = []
    for rec in g.to_dict("records"):
        reg = rec["Region"]
        s = float(rec["sales"] or 0.0)
        gp = float(rec["grossProfit"] or 0.0)
        q = float(rec["qty"] or 0.0)
        fq = float(rec["freeQty"] or 0.0)
        ck = reg.strip().lower()
        lat, lng = (coords_map[ck][0], coords_map[ck][1]) if ck in coords_map else (None, None)
        regions.append({
            "region": reg,
            "sales": round(s, 2),
            "grossProfit": round(gp, 2),
            "marginPct": round((gp / s * 100.0) if s != 0 else 0.0, 2),
            "qty": round(q, 2),
            "freeQty": round(fq, 2),
            "schemeRatioPct": round((fq / q * 100.0) if q > 0 else 0.0, 2),
            "schemeCost": round(float(rec["schemeCost"] or 0.0), 2),
            "bills": int(rec["bills"] or 0),
            "stockists": int(rec["stockists"] or 0),
            "skuCount": int(rec["skuCount"] or 0),
            "growthPct": growth_map.get(reg),
            "contributionPct": round(s / total_sales * 100.0, 2),
            "lat": lat,
            "lng": lng,
        })

    # Top 30 x 30 Region x SKU heatmap
    top_regs = [r["region"] for r in regions[:30]]
    top_skus = df_sales.groupby("SKU")["Item Amount"].sum().nlargest(30).index.tolist()
    hm_df = df_sales.loc[df_sales["Region"].isin(top_regs) & df_sales["SKU"].isin(top_skus)]
    piv = hm_df.pivot_table(index="Region", columns="SKU", values="Item Amount", aggfunc="sum", fill_value=0.0)
    matrix = []
    for ri, rname in enumerate(top_regs):
        if rname not in piv.index:
            continue
        for si, sname in enumerate(top_skus):
            if sname in piv.columns:
                val = round(float(piv.loc[rname, sname]), 2)
                if val > 0:
                    matrix.append([si, ri, val])

    return regions, {"regions": top_regs, "skus": top_skus, "matrix": matrix}


def _compute_products(df_sales, monthly):
    if len(df_sales) == 0:
        return [], [], []
    total_sales = float(df_sales["Item Amount"].sum()) or 1.0
    g = df_sales.groupby(["SKU", "Product", "Pack"], sort=False).agg(
        sales=("Item Amount", "sum"),
        grossProfit=("Profit", "sum"),
        qty=("Qty", "sum"),
        freeQty=("Free Qty", "sum"),
        schemeCost=("_scheme_cost", "sum"),
        avgPts=("PTS", "mean"),
        avgPurchaseRate=("Purchase Rate", "mean"),
        stockistReach=("Stockist Name", "nunique"),
        regionCount=("Region", "nunique"),
        bills=("Bill No", "nunique"),
        batches=("Batch No", "nunique"),
    ).reset_index().sort_values("sales", ascending=False)

    # ABC class (cumulative sales share)
    cum_share = g["sales"].cumsum() / total_sales * 100.0
    abc = np.where(cum_share <= 80.0, "A", np.where(cum_share <= 95.0, "B", "C"))
    g["abc"] = abc

    # XYZ variability from monthly sales CV
    months_all = [m["month"] for m in monthly if not m["isMtd"]]
    cv_map = {}
    if len(months_all) >= 2:
        piv = df_sales.loc[df_sales["_month"].isin(months_all)].pivot_table(
            index="SKU", columns="_month", values="Item Amount", aggfunc="sum", fill_value=0.0
        ).reindex(columns=months_all, fill_value=0.0)
        means = piv.mean(axis=1)
        stds = piv.std(axis=1, ddof=0)
        cvs = np.where(means > 0, stds / means, np.nan)
        for sku_key, cv_val in zip(piv.index, cvs):
            cv_map[sku_key] = None if np.isnan(cv_val) else round(float(cv_val), 2)

    # Growth comparing last 2 months
    growth_map = {}
    if len(monthly) >= 2:
        mp, mc = monthly[-2], monthly[-1]
        gm = df_sales.loc[df_sales["_month"].isin([mp["month"], mc["month"]])].pivot_table(
            index="SKU", columns="_month", values="Item Amount", aggfunc="sum", fill_value=0.0
        )
        for sk in gm.index:
            pv = float(gm.loc[sk, mp["month"]]) / max(mp["days"], 1) if mp["month"] in gm.columns else 0.0
            cv = float(gm.loc[sk, mc["month"]]) / max(mc["days"], 1) if mc["month"] in gm.columns else 0.0
            growth_map[sk] = round((cv - pv) / abs(pv) * 100.0, 1) if pv > 0 else None

    med_margin = _safe_float((g["grossProfit"] / g["sales"].replace(0, np.nan) * 100.0).median(), 0.0)
    products = []
    for rec in g.to_dict("records"):
        s = _safe_float(rec["sales"], 0.0)
        gp = _safe_float(rec["grossProfit"], 0.0)
        q = _safe_float(rec["qty"], 0.0)
        fq = _safe_float(rec["freeQty"], 0.0)
        mpct = (gp / s * 100.0) if s != 0 else 0.0
        cv_v = cv_map.get(rec["SKU"])
        xyz = "Z" if (cv_v is None or cv_v > 1.0) else ("X" if cv_v < 0.5 else "Y")
        gr = growth_map.get(rec["SKU"])
        if gr is None:
            quad = "High Margin" if mpct >= med_margin else "Low Margin"
        elif gr >= 0 and mpct >= med_margin:
            quad = "Star (Grow & Margin)"
        elif gr >= 0 and mpct < med_margin:
            quad = "Volume Driver"
        elif gr < 0 and mpct >= med_margin:
            quad = "Cash Cow (Protect)"
        else:
            quad = "Review / Turnaround"

        products.append({
            "sku": rec["SKU"],
            "product": rec["Product"],
            "pack": rec["Pack"],
            "sales": round(s, 2),
            "grossProfit": round(gp, 2),
            "marginPct": round(mpct, 2),
            "qty": round(q, 2),
            "freeQty": round(fq, 2),
            "schemeRatioPct": round((fq / q * 100.0) if q > 0 else 0.0, 2),
            "schemeCost": _safe_float(rec["schemeCost"], 0.0),
            "earningPerUnit": round((gp / q) if q > 0 else 0.0, 2),
            "avgPts": _safe_float(rec["avgPts"], 0.0),
            "avgPurchaseRate": _safe_float(rec["avgPurchaseRate"], 0.0),
            "stockistReach": int(rec["stockistReach"] or 0),
            "regionCount": int(rec["regionCount"] or 0),
            "bills": int(rec["bills"] or 0),
            "batches": int(rec["batches"] or 0),
            "abcClass": rec["abc"],
            "xyzClass": xyz,
            "cv": cv_v,
            "growthPct": gr,
            "contributionPct": round(s / total_sales * 100.0, 2),
            "quadrant": quad,
        })

    # Packs aggregate
    pg = df_sales.groupby("Pack", sort=False).agg(
        skuCount=("SKU", "nunique"),
        qty=("Qty", "sum"),
        sales=("Item Amount", "sum"),
        grossProfit=("Profit", "sum"),
    ).reset_index().sort_values("sales", ascending=False)
    packs = []
    for rec in pg.head(100).to_dict("records"):
        s = float(rec["sales"] or 0.0)
        gp = float(rec["grossProfit"] or 0.0)
        packs.append({
            "pack": rec["Pack"] or "(Blank)",
            "skuCount": int(rec["skuCount"] or 0),
            "qty": round(float(rec["qty"] or 0.0), 2),
            "sales": round(s, 2),
            "grossProfit": round(gp, 2),
            "marginPct": round((gp / s * 100.0) if s != 0 else 0.0, 2),
        })

    # Batches aggregate
    bg = df_sales.groupby(["Batch No", "SKU"], sort=False).agg(
        qty=("Qty", "sum"),
        freeQty=("Free Qty", "sum"),
        sales=("Item Amount", "sum"),
        bills=("Bill No", "nunique"),
        firstDate=("Date_Str", "min"),
        lastDate=("Date_Str", "max"),
    ).reset_index().sort_values("sales", ascending=False)
    batches = []
    for rec in bg.head(200).to_dict("records"):
        batches.append({
            "batch": rec["Batch No"] or "(Blank)",
            "sku": rec["SKU"],
            "qty": round(float(rec["qty"] or 0.0), 2),
            "freeQty": round(float(rec["freeQty"] or 0.0), 2),
            "sales": round(float(rec["sales"] or 0.0), 2),
            "bills": int(rec["bills"] or 0),
            "firstDate": str(rec["firstDate"] or ""),
            "lastDate": str(rec["lastDate"] or ""),
        })

    return products, packs, batches


def _compute_stockists(df_sales, today_dt, thresholds):
    if len(df_sales) == 0:
        return []
    total_sales = float(df_sales["Item Amount"].sum()) or 1.0
    g = df_sales.groupby("Stockist Name", sort=False).agg(
        code=("Stockist Code", "first"),
        region=("Region", "first"),
        sales=("Item Amount", "sum"),
        grossProfit=("Profit", "sum"),
        qty=("Qty", "sum"),
        freeQty=("Free Qty", "sum"),
        bills=("Bill No", "nunique"),
        skuWidth=("SKU", "nunique"),
        firstDate=("_date", "min"),
        lastDate=("_date", "max"),
    ).reset_index().sort_values("sales", ascending=False)

    g["daysSinceLast"] = (pd.Timestamp(today_dt) - g["lastDate"]).dt.days.fillna(999).astype(int)

    # Order intervals vectorized via groupby shift on unique (Stockist Name, Bill Date)
    bill_dates = df_sales[["Stockist Name", "_date", "Bill No"]].dropna(subset=["_date"]).drop_duplicates(subset=["Stockist Name", "Bill No"]).sort_values(["Stockist Name", "_date"])
    bill_dates["prev_date"] = bill_dates.groupby("Stockist Name")["_date"].shift(1)
    bill_dates["gap"] = (bill_dates["_date"] - bill_dates["prev_date"]).dt.days
    interval_avg = bill_dates.groupby("Stockist Name")["gap"].mean().to_dict()

    # RFM scores (1-5 quintiles via rank pct)
    n = len(g)
    if n >= 5:
        r_score = (np.ceil((1.0 - g["daysSinceLast"].rank(pct=True, method="average")) * 5.0)).clip(1, 5).astype(int)
        f_score = np.ceil(g["bills"].rank(pct=True, method="average") * 5.0).clip(1, 5).astype(int)
        m_score = np.ceil(g["sales"].rank(pct=True, method="average") * 5.0).clip(1, 5).astype(int)
    else:
        r_score = pd.Series([3] * n, index=g.index)
        f_score = pd.Series([3] * n, index=g.index)
        m_score = pd.Series([3] * n, index=g.index)

    g["r"] = r_score
    g["f"] = f_score
    g["m"] = m_score

    lapsed_days = float(thresholds.get("lapsedDays", 60))
    at_risk_days = float(thresholds.get("atRiskDays", 35))

    stockists = []
    for rec in g.to_dict("records"):
        st = rec["Stockist Name"]
        s = float(rec["sales"] or 0.0)
        gp = float(rec["grossProfit"] or 0.0)
        q = float(rec["qty"] or 0.0)
        fq = float(rec["freeQty"] or 0.0)
        bills = int(rec["bills"] or 0)
        dsl = int(rec["daysSinceLast"])
        avg_int = interval_avg.get(st)
        avg_int = None if (avg_int is None or pd.isna(avg_int) or avg_int <= 0) else round(float(avg_int), 1)

        # 30-day reorder probability (memoryless/renewal approximation using observed average interval)
        if avg_int is not None and bills >= 2:
            lam = 1.0 / max(avg_int, 1.0)
            reorder_prob = round((1.0 - math.exp(-lam * 30.0)) * 100.0, 1)
            ratio = dsl / max(avg_int, 1.0)
            if ratio >= 2.2 or dsl >= lapsed_days:
                churn = "High"
            elif ratio >= 1.3 or dsl >= at_risk_days:
                churn = "Medium"
            else:
                churn = "Low"
        else:
            reorder_prob = None
            churn = "High" if dsl >= lapsed_days else ("Medium" if dsl >= at_risk_days else "Insufficient data")

        r, f, m = int(rec["r"]), int(rec["f"]), int(rec["m"])
        if dsl >= lapsed_days:
            seg = "Lapsed"
        elif r >= 4 and f >= 4 and m >= 4:
            seg = "Champions"
        elif r >= 3 and f >= 3:
            seg = "Loyal"
        elif r >= 4 and bills <= 2:
            seg = "New / Trial"
        elif r <= 2 and (f >= 3 or m >= 3):
            seg = "At Risk"
        elif m >= 4:
            seg = "High Value"
        else:
            seg = "Regular"

        stockists.append({
            "stockist": st,
            "code": str(rec["code"] or ""),
            "region": str(rec["region"] or ""),
            "sales": round(s, 2),
            "grossProfit": round(gp, 2),
            "marginPct": round((gp / s * 100.0) if s != 0 else 0.0, 2),
            "qty": round(q, 2),
            "freeQty": round(fq, 2),
            "schemeRatioPct": round((fq / q * 100.0) if q > 0 else 0.0, 2),
            "bills": bills,
            "avgBillValue": round((s / bills) if bills > 0 else 0.0, 2),
            "skuWidth": int(rec["skuWidth"] or 0),
            "daysSinceLast": dsl,
            "firstOrderDate": rec["firstDate"].strftime("%Y-%m-%d") if pd.notna(rec["firstDate"]) else "",
            "lastOrderDate": rec["lastDate"].strftime("%Y-%m-%d") if pd.notna(rec["lastDate"]) else "",
            "avgIntervalDays": avg_int,
            "recencyScore": r,
            "frequencyScore": f,
            "monetaryScore": m,
            "rfmSegment": seg,
            "reorderProb30d": reorder_prob,
            "churnRisk": churn,
            "contributionPct": round(s / total_sales * 100.0, 2),
        })

    return stockists


def _compute_bought_together(df_sales, min_support_bills=3, top_n=40):
    if len(df_sales) == 0:
        return []
    # Keep top 80 SKUs by bill count for fast matrix multiplication
    sku_counts = df_sales.groupby("SKU")["Bill No"].nunique()
    top_skus = sku_counts.loc[sku_counts >= min_support_bills].nlargest(80).index.tolist()
    if len(top_skus) < 2:
        return []
    sub = df_sales.loc[df_sales["SKU"].isin(top_skus), ["Bill No", "SKU"]].drop_duplicates()
    n_bills = max(int(df_sales["Bill No"].nunique()), 1)
    bill_codes = pd.Categorical(sub["Bill No"]).codes
    sku_cat = pd.Categorical(sub["SKU"], categories=top_skus)
    sku_codes = sku_cat.codes
    n_b_sub = int(bill_codes.max()) + 1
    n_s = len(top_skus)
    if n_b_sub == 0:
        return []

    M = np.zeros((n_b_sub, n_s), dtype=np.float32)
    M[bill_codes, sku_codes] = 1.0
    cooc = M.T @ M
    diag = np.diag(cooc).copy()

    pairs = []
    iu, ju = np.triu_indices(n_s, k=1)
    together = cooc[iu, ju]
    mask = together >= min_support_bills
    for i, j, cnt in zip(iu[mask], ju[mask], together[mask]):
        c_i = float(diag[i])
        c_j = float(diag[j])
        sup = float(cnt) / n_bills
        conf_ab = float(cnt) / c_i if c_i > 0 else 0.0
        conf_ba = float(cnt) / c_j if c_j > 0 else 0.0
        lift = sup / ((c_i / n_bills) * (c_j / n_bills)) if (c_i > 0 and c_j > 0) else 0.0
        if lift >= 1.1:
            pairs.append({
                "skuA": top_skus[i],
                "skuB": top_skus[j],
                "billsTogether": int(cnt),
                "supportPct": round(sup * 100.0, 2),
                "confidenceAB": round(conf_ab * 100.0, 1),
                "confidenceBA": round(conf_ba * 100.0, 1),
                "lift": round(lift, 2),
            })
    pairs.sort(key=lambda x: (x["lift"], x["billsTogether"]), reverse=True)
    return pairs[:top_n]


def _compute_white_space(df_sales, today_dt, thresholds):
    min_st = int(thresholds.get("whiteSpaceMinStockists", 2))
    min_share = float(thresholds.get("whiteSpaceMinSharePct", 25.0))
    conv_pct = float(thresholds.get("whiteSpaceConversionPct", 30.0))
    lapsed_days = float(thresholds.get("lapsedDays", 60))

    if len(df_sales) == 0:
        return {"summary": {"totalOpportunities": 0, "totalPotentialValue": 0, "totalPotentialProfit": 0}, "opportunities": [], "heatmap": {"stockists": [], "skus": [], "regions": [], "cells": []}, "regionsWithData": []}

    paid_df = df_sales.loc[df_sales["Qty"].fillna(0) > 0].copy()
    if len(paid_df) == 0:
        return {"summary": {"totalOpportunities": 0, "totalPotentialValue": 0, "totalPotentialProfit": 0}, "opportunities": [], "heatmap": {"stockists": [], "skus": [], "regions": [], "cells": []}, "regionsWithData": []}

    # Pre-aggregate stockist x SKU across entire filtered slice
    st_sku = paid_df.groupby(["Region", "Stockist Name", "SKU", "Product", "Pack"], sort=False).agg(
        qty=("Qty", "sum"),
        pts=("PTS", "median"),
        sales=("Item Amount", "sum"),
        gp=("Profit", "sum"),
        lastDate=("_date", "max"),
    ).reset_index()
    st_sku["daysAgo"] = (pd.Timestamp(today_dt) - st_sku["lastDate"]).dt.days.fillna(999).astype(int)

    opportunities = []
    regions_list = sorted(st_sku["Region"].unique().tolist())

    for reg in regions_list:
        rdf = st_sku.loc[st_sku["Region"] == reg]
        reg_stockists = sorted(rdf["Stockist Name"].unique().tolist())
        n_reg_st = len(reg_stockists)
        if n_reg_st < 2:
            continue

        # Vectorized binary matrix per region for similarity scoring
        skus_reg = sorted(rdf["SKU"].unique().tolist())
        st_idx_map = {s: i for i, s in enumerate(reg_stockists)}
        sku_idx_map = {s: i for i, s in enumerate(skus_reg)}

        r_st_codes = rdf["Stockist Name"].map(st_idx_map).to_numpy()
        r_sku_codes = rdf["SKU"].map(sku_idx_map).to_numpy()
        B = np.zeros((n_reg_st, len(skus_reg)), dtype=np.float32)
        B[r_st_codes, r_sku_codes] = 1.0
        norms = np.linalg.norm(B, axis=1, keepdims=True)
        norms[norms == 0] = 1.0
        Bn = B / norms
        sim = Bn @ Bn.T  # cosine similarity matrix (n_reg_st x n_reg_st)
        np.fill_diagonal(sim, 0.0)

        # Track last date matrix for lapsed detection
        days_mat = np.full((n_reg_st, len(skus_reg)), -1, dtype=np.int32)
        days_mat[r_st_codes, r_sku_codes] = rdf["daysAgo"].to_numpy()

        # Peer median stats per SKU in region
        sku_stats = rdf.groupby(["SKU", "Product", "Pack"], sort=False).agg(
            buyers=("Stockist Name", "nunique"),
            medQty=("qty", "median"),
            medPts=("pts", "median"),
            totSales=("sales", "sum"),
            totGp=("gp", "sum"),
        ).reset_index()

        # Eligibility: bought by >= min_st OR >= min_share% of active stockists in region
        thresh_share = n_reg_st * (min_share / 100.0)
        eligible = sku_stats.loc[(sku_stats["buyers"] >= min_st) | (sku_stats["buyers"] >= thresh_share)]

        for rec in eligible.to_dict("records"):
            sku = rec["SKU"]
            si = sku_idx_map[sku]
            buy_vec = B[:, si]  # 1 where bought, 0 never
            day_vec = days_mat[:, si]
            missing_indices = np.where((buy_vec == 0) | (day_vec >= lapsed_days))[0]
            if len(missing_indices) == 0:
                continue

            # Vectorized basket similarity score to peers who currently buy this SKU
            active_buyers_vec = ((buy_vec == 1) & (day_vec < lapsed_days)).astype(np.float32)
            active_cnt = float(active_buyers_vec.sum())
            lapsed_cnt = int(((buy_vec == 1) & (day_vec >= lapsed_days)).sum())
            never_cnt = int((buy_vec == 0).sum())

            if active_cnt > 0:
                sim_sum = sim @ active_buyers_vec
                denom = np.maximum(sim.sum(axis=1), 1e-6)
                likelihood_vec = np.clip(sim_sum / denom * 100.0, 0.0, 100.0)
            else:
                likelihood_vec = np.full(n_reg_st, 25.0)

            med_qty = _safe_float(rec["medQty"], 0.0)
            med_pts = _safe_float(rec["medPts"], 0.0)
            tot_s = _safe_float(rec["totSales"], 0.0)
            tot_gp = _safe_float(rec["totGp"], 0.0)
            med_margin = (tot_gp / tot_s) if tot_s > 0 else 0.0
            unit_expected_val = med_qty * med_pts * (conv_pct / 100.0)
            pot_val = unit_expected_val * len(missing_indices)
            pot_gp = pot_val * med_margin

            # Lookup last bought dates
            last_map = rdf.loc[rdf["SKU"] == sku].set_index("Stockist Name")["lastDate"].dt.strftime("%Y-%m-%d").to_dict()
            missing_list = []
            for mi in missing_indices:
                sname = reg_stockists[mi]
                is_lapsed = bool(buy_vec[mi] == 1 and day_vec[mi] >= lapsed_days)
                missing_list.append({
                    "stockist": sname,
                    "status": "Lapsed" if is_lapsed else "Never bought",
                    "similarityPct": round(float(likelihood_vec[mi]), 1),
                    "expectedValue": round(unit_expected_val, 2),
                    "expectedProfit": round(unit_expected_val * med_margin, 2),
                    "lastBought": last_map.get(sname) if is_lapsed else None,
                })
            missing_list.sort(key=lambda x: x["similarityPct"], reverse=True)

            opportunities.append({
                "id": _stable_id("WS", f"{reg}||{sku}"),
                "region": reg,
                "sku": sku,
                "product": rec["Product"],
                "pack": rec["Pack"],
                "activeStockistsInRegion": n_reg_st,
                "buyingStockists": int(active_cnt),
                "lapsedStockists": lapsed_cnt,
                "neverBoughtStockists": never_cnt,
                "adoptionPct": round(int(rec["buyers"]) / n_reg_st * 100.0, 1),
                "medianPaidQty": round(med_qty, 2),
                "medianPts": round(med_pts, 2),
                "medianMarginPct": round(med_margin * 100.0, 2),
                "potentialValue": round(pot_val, 2),
                "potentialProfit": round(pot_gp, 2),
                "missingStockists": missing_list[:50],
            })

    opportunities.sort(key=lambda x: x["potentialProfit"], reverse=True)
    STATE["whitespace_cache"] = opportunities

    # Top 30 x 30 heatmap (0 = never, 1 = lapsed, 2 = bought)
    top_st = paid_df.groupby("Stockist Name")["Item Amount"].sum().nlargest(30).index.tolist()
    top_sk = paid_df.groupby("SKU")["Item Amount"].sum().nlargest(30).index.tolist()
    sub_hm = st_sku.loc[st_sku["Stockist Name"].isin(top_st) & st_sku["SKU"].isin(top_sk)]
    cell_map = {}
    for rec in sub_hm.to_dict("records"):
        status = 1 if rec["daysAgo"] >= lapsed_days else 2
        cell_map[(rec["Stockist Name"], rec["SKU"])] = (status, f"{rec['lastDate'].strftime('%Y-%m-%d')} · {rec['qty']:.0f} units")
    cells = []
    for xi, sk in enumerate(top_sk):
        for yi, st in enumerate(top_st):
            val, tip = cell_map.get((st, sk), (0, "Never bought"))
            cells.append([xi, yi, val, tip])

    return {
        "summary": {
            "totalOpportunities": len(opportunities),
            "totalPotentialValue": round(sum(o["potentialValue"] for o in opportunities), 2),
            "totalPotentialProfit": round(sum(o["potentialProfit"] for o in opportunities), 2),
        },
        "opportunities": opportunities[:200],
        "heatmap": {
            "stockists": top_st,
            "skus": top_sk,
            "regions": regions_list,
            "cells": cells,
        },
        "regionsWithData": regions_list,
    }


def _compute_issues(df_sales, monthly, regions, products, stockists, pairs, thresholds):
    issues = []
    if len(df_sales) == 0:
        STATE["issues_cache"] = {}
        return [], {"total": 0, "high": 0, "medium": 0, "low": 0, "byCategory": {}}

    fall_pct = float(thresholds.get("fallingSalesPct", 20))
    margin_drop = float(thresholds.get("marginErosionPts", 5))
    sch_alert = float(thresholds.get("schemeRatioAlertPct", 15))
    sch_ineq = float(thresholds.get("schemeInequalityPts", 8))
    rate_var = float(thresholds.get("rateVariationPct", 5))
    narrow_pct = float(thresholds.get("narrowReachPct", 20))
    conc_pct = float(thresholds.get("concentrationPct", 40))
    mend_pct = float(thresholds.get("monthEndSpikeSharePct", 45))
    high_m_cut = float(thresholds.get("highMarginCutoffPct", 35))
    slow_bot_pct = float(thresholds.get("slowSkuBottomPct", 25))

    seen_issue_ids = {}

    def _add(cat, title, summary, sev, conf, stake, formula, region, sku, stockist, e_headers, e_rows, hyps, chart=None):
        base_id = _stable_id("ISS", f"{cat}||{region or ''}||{sku or ''}||{stockist or ''}")
        if base_id in seen_issue_ids:
            # Disambiguate cleanly using title (e.g. different months in same region), then counter if still identical
            iid = _stable_id("ISS", f"{cat}||{region or ''}||{sku or ''}||{stockist or ''}||{title}")
            if iid in seen_issue_ids:
                cnt = seen_issue_ids[base_id] + 1
                seen_issue_ids[base_id] = cnt
                iid = f"{base_id}-{cnt}"
        else:
            iid = base_id
            seen_issue_ids[base_id] = 1
        seen_issue_ids[iid] = seen_issue_ids.get(iid, 1)
        sev_w = 3 if sev == "High" else (2 if sev == "Medium" else 1)
        prio = round(sev_w * 30 + math.log10(max(abs(stake), 10.0)) * 12, 1)
        obj = {
            "id": iid,
            "category": cat,
            "title": title,
            "summary": summary,
            "severity": sev,
            "confidence": conf,
            "priorityScore": prio,
            "inrAtStake": round(max(0.0, float(stake)), 2),
            "formulaText": formula,
            "region": region,
            "sku": sku,
            "stockist": stockist,
            "evidenceHeaders": e_headers,
            "evidenceRows": e_rows[:15],
            "hypotheses": hyps,
            "chartData": chart,
        }
        issues.append(obj)

    total_stockists = max(len(stockists), 1)
    total_sales = float(df_sales["Item Amount"].sum()) or 1.0

    # 1. Falling Sales (decomposed into fewer buyers, fewer orders, smaller orders, lower rate)
    if len(monthly) >= 2:
        mp, mc = monthly[-2], monthly[-1]
        d_prev = df_sales.loc[df_sales["_month"] == mp["month"]]
        d_curr = df_sales.loc[df_sales["_month"] == mc["month"]]
        prev_g = d_prev.groupby("SKU").agg(sales=("Item Amount", "sum"), buyers=("Stockist Name", "nunique"), bills=("Bill No", "nunique"), qty=("Qty", "sum"))
        curr_g = d_curr.groupby("SKU").agg(sales=("Item Amount", "sum"), buyers=("Stockist Name", "nunique"), bills=("Bill No", "nunique"), qty=("Qty", "sum"))
        comp = prev_g.join(curr_g, lsuffix="_p", rsuffix="_c", how="left").fillna(0.0)
        comp["rate_p"] = comp["sales_p"] / max(mp["days"], 1)
        comp["rate_c"] = comp["sales_c"] / max(mc["days"], 1)
        comp["chg_pct"] = np.where(comp["rate_p"] > 0, (comp["rate_c"] - comp["rate_p"]) / comp["rate_p"] * 100.0, 0.0)
        falling = comp.loc[(comp["chg_pct"] <= -fall_pct) & (comp["sales_p"] > 5000)].sort_values("sales_p", ascending=False).head(30)
        for sku_name, row in falling.iterrows():
            drop_val = max(0.0, (row["rate_p"] - row["rate_c"]) * max(mc["days"], 1))
            buyers_d = int(row["buyers_c"] - row["buyers_p"])
            bills_d = int(row["bills_c"] - row["bills_p"])
            abv_p = row["sales_p"] / max(row["bills_p"], 1)
            abv_c = row["sales_c"] / max(row["bills_c"], 1)
            pts_p = row["sales_p"] / max(row["qty_p"], 1)
            pts_c = row["sales_c"] / max(row["qty_c"], 1)
            drivers = []
            if buyers_d < 0: drivers.append(f"fewer buyers ({int(row['buyers_p'])}→{int(row['buyers_c'])})")
            if bills_d < 0: drivers.append(f"fewer orders ({int(row['bills_p'])}→{int(row['bills_c'])})")
            if abv_c < abv_p * 0.9: drivers.append(f"smaller order size")
            if pts_c < pts_p * 0.95: drivers.append(f"lower effective rate")
            drv_txt = ", ".join(drivers) if drivers else "broad volume slowdown"
            _add(
                "Falling Sales",
                f"{sku_name}: daily sales fell {abs(row['chg_pct']):.1f}%",
                f"{mc['label']} daily sales dropped from ₹{row['rate_p']:,.0f}/day to ₹{row['rate_c']:,.0f}/day, driven by {drv_txt}.",
                "High" if abs(row["chg_pct"]) >= fall_pct * 1.5 else "Medium",
                "High" if not mc["isMtd"] else "Medium",
                drop_val,
                "(Prev daily rate − Curr daily rate) × Current days",
                None, sku_name, None,
                ["Metric", mp["label"], mc["label"]],
                [
                    ["Daily Sales (₹)", round(row["rate_p"], 2), round(row["rate_c"], 2)],
                    ["Active Buyers", int(row["buyers_p"]), int(row["buyers_c"])],
                    ["Bills", int(row["bills_p"]), int(row["bills_c"])],
                    ["Avg Order (₹)", round(abv_p, 2), round(abv_c, 2)],
                    ["Avg Effective PTS (₹)", round(pts_p, 2), round(pts_c, 2)],
                ],
                [
                    {"cause": "Stockist ordering cycle shifted or stock remained unsold", "fieldCheck": "Verify closing stock with top dropped stockists."},
                    {"cause": "Field coverage or competitor pressure reduced secondary pull", "fieldCheck": "Confirm doctor/chemist demand trend in top territories."},
                ],
                {"labels": [mp["label"], mc["label"]], "values": [round(row["rate_p"], 2), round(row["rate_c"], 2)], "label": "Daily Sales (₹)"},
            )

    # 2. Loss lines & margin erosion
    loss_df = df_sales.loc[df_sales["Profit"] < 0]
    if len(loss_df) > 0:
        lg = loss_df.groupby("SKU").agg(loss=("Profit", "sum"), lines=("Profit", "count"), free=("Free Qty", "sum"), qty=("Qty", "sum"), sales=("Item Amount", "sum")).sort_values("loss").head(20)
        for sku_name, row in lg.iterrows():
            _add(
                "Loss Lines",
                f"{sku_name}: ₹{abs(row['loss']):,.0f} negative-profit lines",
                f"{int(row['lines'])} line(s) generated negative profit (total loss ₹{abs(row['loss']):,.0f}).",
                "High" if abs(row["loss"]) > 5000 else "Medium",
                "High",
                abs(row["loss"]),
                "Sum of |Profit| on lines where Profit < 0",
                None, sku_name, None,
                ["SKU", "Loss Lines", "Paid Qty", "Free Qty", "Sales (₹)", "Loss (₹)"],
                [[sku_name, int(row["lines"]), round(row["qty"], 1), round(row["free"], 1), round(row["sales"], 2), round(row["loss"], 2)]],
                [
                    {"cause": "Excess free quantity or PTS below landed purchase cost", "fieldCheck": "Audit free-only bills and approved scheme slabs for this SKU."},
                ],
            )

    if len(monthly) >= 2:
        mp, mc = monthly[-2], monthly[-1]
        d_prev = df_sales.loc[df_sales["_month"] == mp["month"]].groupby("SKU").agg(s=("Item Amount", "sum"), p=("Profit", "sum"))
        d_curr = df_sales.loc[df_sales["_month"] == mc["month"]].groupby("SKU").agg(s=("Item Amount", "sum"), p=("Profit", "sum"))
        mcomp = d_prev.join(d_curr, lsuffix="_p", rsuffix="_c", how="inner")
        mcomp["m_p"] = np.where(mcomp["s_p"] > 0, mcomp["p_p"] / mcomp["s_p"] * 100.0, np.nan)
        mcomp["m_c"] = np.where(mcomp["s_c"] > 0, mcomp["p_c"] / mcomp["s_c"] * 100.0, np.nan)
        mcomp["drop"] = mcomp["m_p"] - mcomp["m_c"]
        erod = mcomp.loc[(mcomp["drop"] >= margin_drop) & (mcomp["s_c"] > 3000)].sort_values("s_c", ascending=False).head(15)
        for sku_name, row in erod.iterrows():
            stake = row["s_c"] * (row["drop"] / 100.0)
            _add(
                "Margin Erosion",
                f"{sku_name}: margin fell {row['drop']:.1f} pts",
                f"Gross margin fell from {row['m_p']:.1f}% ({mp['label']}) to {row['m_c']:.1f}% ({mc['label']}).",
                "High" if row["drop"] >= margin_drop * 1.6 else "Medium",
                "High",
                stake,
                "Current Sales × (Prev Margin % − Curr Margin %) / 100",
                None, sku_name, None,
                ["Period", "Sales (₹)", "Profit (₹)", "Margin %"],
                [
                    [mp["label"], round(row["s_p"], 2), round(row["p_p"], 2), round(row["m_p"], 2)],
                    [mc["label"], round(row["s_c"], 2), round(row["p_c"], 2), round(row["m_c"], 2)],
                ],
                [
                    {"cause": "Higher free-goods ratio or purchase rate increase", "fieldCheck": "Compare batch Purchase Rate and Free/Qty ratio between the two months."},
                ],
            )

    # 3. High scheme without volume growth
    if len(monthly) >= 2:
        mp, mc = monthly[-2], monthly[-1]
        dp = df_sales.loc[df_sales["_month"] == mp["month"]].groupby("SKU").agg(q=("Qty", "sum"), f=("Free Qty", "sum"), sc=("_scheme_cost", "sum"))
        dc = df_sales.loc[df_sales["_month"] == mc["month"]].groupby("SKU").agg(q=("Qty", "sum"), f=("Free Qty", "sum"), sc=("_scheme_cost", "sum"))
        scomp = dp.join(dc, lsuffix="_p", rsuffix="_c", how="inner")
        scomp["sr_c"] = np.where(scomp["q_c"] > 0, scomp["f_c"] / scomp["q_c"] * 100.0, 0.0)
        scomp["dq_p"] = scomp["q_p"] / max(mp["days"], 1)
        scomp["dq_c"] = scomp["q_c"] / max(mc["days"], 1)
        bad_sch = scomp.loc[(scomp["sr_c"] >= sch_alert) & (scomp["dq_c"] <= scomp["dq_p"])].sort_values("sc_c", ascending=False).head(15)
        for sku_name, row in bad_sch.iterrows():
            _add(
                "Scheme Leakage",
                f"{sku_name}: {row['sr_c']:.1f}% scheme without volume growth",
                f"Free goods cost ₹{row['sc_c']:,.0f} in {mc['label']} while daily paid qty did not grow ({row['dq_p']:.1f}→{row['dq_c']:.1f}/day).",
                "High" if row["sc_c"] > 10000 else "Medium",
                "Medium",
                row["sc_c"],
                "Current month Free Qty × Purchase Rate",
                None, sku_name, None,
                ["Period", "Daily Paid Qty", "Free Qty", "Scheme Cost (₹)"],
                [
                    [mp["label"], round(row["dq_p"], 2), round(row["f_p"], 1), round(row["sc_p"], 2)],
                    [mc["label"], round(row["dq_c"], 2), round(row["f_c"], 1), round(row["sc_c"], 2)],
                ],
                [
                    {"cause": "Scheme subsidizes existing base demand without pulling new volume", "fieldCheck": "Check if buyers placed normal reorder quantities and took extra free strips."},
                ],
            )

    # 4 & 5. Unequal schemes & unequal rates across stockists for same SKU
    paid_pos = df_sales.loc[df_sales["Qty"] > 0]
    if len(paid_pos) > 0:
        ss = paid_pos.groupby(["SKU", "Stockist Name"]).agg(q=("Qty", "sum"), f=("Free Qty", "sum"), pts=("PTS", "median"), sc=("_scheme_cost", "sum")).reset_index()
        ss["sr"] = ss["f"] / ss["q"] * 100.0
        sku_spread = ss.groupby("SKU").agg(st_cnt=("Stockist Name", "nunique"), sr_min=("sr", "min"), sr_max=("sr", "max"), pts_min=("pts", "min"), pts_max=("pts", "max"), med_pts=("pts", "median"), tot_q=("q", "sum"), tot_sc=("sc", "sum"))
        # Unequal schemes
        ue_sch = sku_spread.loc[(sku_spread["st_cnt"] >= 3) & ((sku_spread["sr_max"] - sku_spread["sr_min"]) >= sch_ineq)].sort_values("tot_sc", ascending=False).head(12)
        for sku_name, row in ue_sch.iterrows():
            sub = ss.loc[ss["SKU"] == sku_name].sort_values("sr", ascending=False)
            _add(
                "Unequal Schemes",
                f"{sku_name}: scheme varies {row['sr_min']:.1f}% to {row['sr_max']:.1f}%",
                f"Across {int(row['st_cnt'])} stockists, free-goods ratio differs by {row['sr_max'] - row['sr_min']:.1f} pts.",
                "Medium",
                "High",
                row["tot_sc"] * 0.25,
                "25% of SKU scheme cost (potential standardization saving)",
                None, sku_name, None,
                ["Stockist", "Paid Qty", "Free Qty", "Scheme %"],
                [[r["Stockist Name"], round(r["q"], 1), round(r["f"], 1), round(r["sr"], 1)] for r in sub.head(8).to_dict("records")],
                [{"cause": "Unstandardized local approvals or legacy bonus deals", "fieldCheck": "Confirm scheme approval circulars for highest-ratio stockists."}],
            )
        # Unequal rates
        sku_spread["rate_spread_pct"] = np.where(sku_spread["med_pts"] > 0, (sku_spread["pts_max"] - sku_spread["pts_min"]) / sku_spread["med_pts"] * 100.0, 0.0)
        ue_rate = sku_spread.loc[(sku_spread["st_cnt"] >= 2) & (sku_spread["rate_spread_pct"] >= rate_var)].sort_values("rate_spread_pct", ascending=False).head(12)
        for sku_name, row in ue_rate.iterrows():
            sub = ss.loc[ss["SKU"] == sku_name].sort_values("pts")
            leak = float(((row["pts_max"] - sub["pts"]) * sub["q"]).clip(lower=0).sum())
            _add(
                "Unequal Rates",
                f"{sku_name}: PTS varies {row['rate_spread_pct']:.1f}% across stockists",
                f"Median PTS ranges from ₹{row['pts_min']:,.2f} to ₹{row['pts_max']:,.2f} across {int(row['st_cnt'])} stockists.",
                "High" if row["rate_spread_pct"] >= rate_var * 2 else "Medium",
                "High",
                leak,
                "Sum((Max PTS − Stockist PTS) × Paid Qty)",
                None, sku_name, None,
                ["Stockist", "Paid Qty", "Median PTS (₹)"],
                [[r["Stockist Name"], round(r["q"], 1), round(r["pts"], 2)] for r in sub.head(8).to_dict("records")],
                [{"cause": "Old price list billed, manual override, or institutional rate billed to trade", "fieldCheck": "Verify approved price card and billing master for lowest-PTS accounts."}],
            )

    # 6. Free-only supply without paid follow-up
    fo = df_sales.loc[(df_sales["Qty"] == 0) & (df_sales["Free Qty"] > 0)]
    if len(fo) > 0:
        paid_pairs = set(zip(paid_pos["Stockist Name"], paid_pos["SKU"]))
        fo_grp = fo.groupby(["Stockist Name", "SKU", "Region"], sort=False).agg(free_q=("Free Qty", "sum"), cost=("_scheme_cost", "sum"), bills=("Bill No", "nunique")).reset_index()
        fo_grp["has_paid"] = [((r["Stockist Name"], r["SKU"]) in paid_pairs) for r in fo_grp.to_dict("records")]
        unconverted = fo_grp.loc[~fo_grp["has_paid"]].sort_values("cost", ascending=False).head(15)
        for rec in unconverted.to_dict("records"):
            _add(
                "Free-Only Supply",
                f"{rec['Stockist Name']}: free-only {rec['SKU']}",
                f"Supplied {rec['free_q']:.0f} free units (cost ₹{rec['cost']:,.0f}) across {int(rec['bills'])} bill(s) with zero paid follow-up.",
                "Medium",
                "High",
                rec["cost"],
                "Free Qty × Purchase Rate (no paid order recorded)",
                rec["Region"], rec["SKU"], rec["Stockist Name"],
                ["Stockist", "Region", "SKU", "Free Qty", "Cost (₹)"],
                [[rec["Stockist Name"], rec["Region"], rec["SKU"], round(rec["free_q"], 1), round(rec["cost"], 2)]],
                [{"cause": "Trial/replacement supply not converted to commercial order", "fieldCheck": "Ask rep whether stock was sold through and why no paid PO followed."}],
            )

    # 7 & 8. Lapsed & At-risk stockists
    for s in stockists:
        if s["churnRisk"] == "High":
            _add(
                "Lapsed Stockist",
                f"{s['stockist']}: no order for {s['daysSinceLast']} days",
                f"Previously billed ₹{s['sales']:,.0f} across {s['bills']} bill(s) in {s['region']}. Last bill: {s['lastOrderDate']}.",
                "High" if s["sales"] > total_sales * 0.02 else "Medium",
                "High" if s["bills"] >= 2 else "Medium",
                s["sales"] / max(len(monthly), 1),
                "Historical average monthly sales at risk",
                s["region"], None, s["stockist"],
                ["Stockist", "Last Order", "Days Inactive", "Avg Interval", "Sales (₹)"],
                [[s["stockist"], s["lastOrderDate"], s["daysSinceLast"], s["avgIntervalDays"] or "N/A", s["sales"]]],
                [{"cause": "Credit dispute, service delay, stockout, or competitor switch", "fieldCheck": "Call stockist owner and check pending payments/claims before pitching."}],
            )
        elif s["churnRisk"] == "Medium":
            _add(
                "At-Risk Stockist",
                f"{s['stockist']}: order interval overdue ({s['daysSinceLast']}d)",
                f"Average reorder interval is {s['avgIntervalDays'] or 'N/A'} days; 30-day reorder likelihood is {s['reorderProb30d'] or 0:.0f}%.",
                "Medium",
                "Medium",
                s["sales"] / max(len(monthly), 1) * 0.5,
                "50% of historical monthly sales at risk",
                s["region"], None, s["stockist"],
                ["Stockist", "Last Order", "Days Since", "Avg Interval", "Reorder Prob %"],
                [[s["stockist"], s["lastOrderDate"], s["daysSinceLast"], s["avgIntervalDays"] or "N/A", s["reorderProb30d"] or "N/A"]],
                [{"cause": "Slower secondary depletion or delayed rep visit", "fieldCheck": "Schedule proactive follow-up visit before next cycle closes."}],
            )

    # 9. Trial without repeat (single bill stockists with decent value)
    single_bill = [s for s in stockists if s["bills"] == 1 and s["daysSinceLast"] >= 15]
    single_bill.sort(key=lambda x: x["sales"], reverse=True)
    for s in single_bill[:10]:
        _add(
            "Trial Without Repeat",
            f"{s['stockist']}: 1 bill only ({s['daysSinceLast']}d ago)",
            f"Placed a single trial bill worth ₹{s['sales']:,.0f} ({s['skuWidth']} SKU(s)) with no repeat purchase.",
            "Low" if s["sales"] < 10000 else "Medium",
            "Medium",
            s["sales"],
            "First bill value (potential recurring cycle if converted)",
            s["region"], None, s["stockist"],
            ["Stockist", "Region", "Bill Date", "Bill Value (₹)", "SKUs"],
            [[s["stockist"], s["region"], s["firstOrderDate"], s["sales"], s["skuWidth"]]],
            [{"cause": "Initial stock still moving or poor post-delivery follow-up", "fieldCheck": "Confirm shelf off-take of the trial order."}],
        )

    # 10 & 16. Narrow reach & High margin with low reach
    for p in products:
        reach_pct = p["stockistReach"] / total_stockists * 100.0
        if reach_pct < narrow_pct and p["marginPct"] >= high_m_cut and p["sales"] > 0:
            est = p["sales"] * (min(narrow_pct, 40.0) / max(reach_pct, 1.0) - 1.0) * 0.25
            _add(
                "High Margin Low Reach",
                f"{p['sku']}: {p['marginPct']:.1f}% margin, only {reach_pct:.0f}% reach",
                f"Strong margin ({p['marginPct']:.1f}%) sold to only {p['stockistReach']} of {total_stockists} stockists.",
                "High" if p["marginPct"] >= 45 else "Medium",
                "High",
                est,
                "Conservative 25% capture if reach expands to target share",
                None, p["sku"], None,
                ["SKU", "Sales (₹)", "Margin %", "Reach", "Reach %"],
                [[p["sku"], p["sales"], p["marginPct"], f"{p['stockistReach']}/{total_stockists}", round(reach_pct, 1)]],
                [{"cause": "Promoted only in select territories despite strong unit economics", "fieldCheck": "Check prescriber focus list and rep detailing coverage in non-buying regions."}],
            )
        elif reach_pct < narrow_pct and p["abcClass"] in ("A", "B"):
            _add(
                "Narrow Reach",
                f"{p['sku']}: ABC {p['abcClass']} SKU in only {reach_pct:.0f}% stockists",
                f"High-revenue SKU concentrated in {p['stockistReach']} stockists ({p['regionCount']} region(s)).",
                "Medium",
                "Medium",
                p["sales"] * 0.15,
                "15% incremental expansion estimate",
                None, p["sku"], None,
                ["SKU", "ABC", "Sales (₹)", "Stockists", "Regions"],
                [[p["sku"], p["abcClass"], p["sales"], p["stockistReach"], p["regionCount"]]],
                [{"cause": "Territory skew or missing distribution appointment", "fieldCheck": "Review White Space list for this SKU."}],
            )

    # 11. Missed cross-sell from top bought-together pairs
    if pairs:
        for pr_item in pairs[:6]:
            if pr_item["lift"] >= 1.5 and pr_item["billsTogether"] >= 3:
                _add(
                    "Missed Cross-Sell",
                    f"Pair {pr_item['skuA']} + {pr_item['skuB']} (lift {pr_item['lift']}x)",
                    f"Co-purchased on {pr_item['billsTogether']} bills ({pr_item['confidenceAB']:.0f}% of {pr_item['skuA']} buyers also add {pr_item['skuB']}).",
                    "Low",
                    "Medium",
                    0.0,
                    "See White Space for stockist-level INR estimate",
                    None, pr_item["skuA"], None,
                    ["SKU A", "SKU B", "Bills Together", "Support %", "Lift"],
                    [[pr_item["skuA"], pr_item["skuB"], pr_item["billsTogether"], pr_item["supportPct"], pr_item["lift"]]],
                    [{"cause": "Reps pitch single SKUs instead of natural therapy basket", "fieldCheck": "Pitch pair to stockists currently ordering only one of the two SKUs."}],
                )

    # 12. Concentration risk
    if stockists and stockists[0]["contributionPct"] >= conc_pct:
        top = stockists[0]
        _add(
            "Concentration Risk",
            f"Top stockist {top['stockist']} holds {top['contributionPct']:.1f}% of sales",
            f"Revenue is heavily concentrated in one stockist (₹{top['sales']:,.0f} of ₹{total_sales:,.0f}).",
            "High",
            "High",
            top["sales"] * 0.25,
            "25% of top stockist sales (shock exposure)",
            top["region"], None, top["stockist"],
            ["Stockist", "Sales (₹)", "Share %", "Margin %"],
            [[s["stockist"], s["sales"], s["contributionPct"], s["marginPct"]] for s in stockists[:5]],
            [{"cause": "Narrow distribution base", "fieldCheck": "Prioritize onboarding 2–3 secondary stockists in the same region."}],
        )

    # 13. Weak region vs peers
    if len(regions) >= 2:
        med_reg_sales = float(np.median([r["sales"] for r in regions]))
        med_reg_margin = float(np.median([r["marginPct"] for r in regions]))
        for r in regions:
            if r["marginPct"] < med_reg_margin - margin_drop:
                stake = r["sales"] * ((med_reg_margin - r["marginPct"]) / 100.0)
                _add(
                    "Weak Region vs Peers",
                    f"{r['region']}: margin {r['marginPct']:.1f}% vs {med_reg_margin:.1f}% peer median",
                    f"Region sales ₹{r['sales']:,.0f} trails peer margin median by {med_reg_margin - r['marginPct']:.1f} pts.",
                    "High" if stake > 25000 else "Medium",
                    "High",
                    stake,
                    "Region Sales × (Peer Median Margin % − Region Margin %) / 100",
                    r["region"], None, None,
                    ["Region", "Sales (₹)", "Margin %", "Scheme %", "Stockists"],
                    [[rg["region"], rg["sales"], rg["marginPct"], rg["schemeRatioPct"], rg["stockists"]] for rg in regions[:8]],
                    [{"cause": "Higher regional scheme intensity or unfavorable SKU mix", "fieldCheck": "Compare regional scheme ratio and top 5 SKUs against best region."}],
                )

    # 14. Month-end billing spike
    complete_months = [m["month"] for m in monthly if not m["isMtd"]]
    if complete_months:
        comp_df = df_sales.loc[df_sales["_month"].isin(complete_months)]
        reg_m = comp_df.groupby(["Region", "_month"]).agg(
            tot=("Item Amount", "sum"),
            end_tot=("Item Amount", lambda s: s.loc[comp_df.loc[s.index, "_day"] >= 25].sum())
        ).reset_index()
        reg_m["end_share"] = np.where(reg_m["tot"] > 0, reg_m["end_tot"] / reg_m["tot"] * 100.0, 0.0)
        spikes = reg_m.loc[(reg_m["end_share"] >= mend_pct) & (reg_m["tot"] > 20000)].sort_values("end_share", ascending=False).head(8)
        for rec in spikes.to_dict("records"):
            _add(
                "Month-End Spike",
                f"{rec['Region']} ({rec['_month']}): {rec['end_share']:.0f}% billed in last week",
                f"₹{rec['end_tot']:,.0f} of ₹{rec['tot']:,.0f} was billed on/after the 25th (potential channel stuffing).",
                "Medium",
                "High",
                rec["end_tot"] * 0.1,
                "10% of late-month billings (return/credit risk estimate)",
                rec["Region"], None, None,
                ["Region", "Month", "Total (₹)", "Day 25+ (₹)", "Share %"],
                [[rec["Region"], rec["_month"], round(rec["tot"], 2), round(rec["end_tot"], 2), round(rec["end_share"], 1)]],
                [{"cause": "Target chasing at month close causing front-loaded orders", "fieldCheck": "Check if next month's week-1 orders drop or credit notes follow."}],
            )

    # 15. Slow SKUs (bottom percentile)
    if len(products) >= 8:
        cutoff_idx = max(1, int(len(products) * (1.0 - slow_bot_pct / 100.0)))
        slow = [p for p in products[cutoff_idx:] if p["sales"] > 0]
        slow.sort(key=lambda x: x["sales"])
        for p in slow[:8]:
            _add(
                "Slow SKU",
                f"{p['sku']}: slow mover (₹{p['sales']:,.0f})",
                f"In bottom {slow_bot_pct:.0f}% by sales with {p['stockistReach']} buying stockists.",
                "Low",
                "High",
                p["sales"],
                "SKU sales tied in slow-moving portfolio",
                None, p["sku"], None,
                ["SKU", "Sales (₹)", "Paid Qty", "Margin %", "Reach"],
                [[p["sku"], p["sales"], p["qty"], p["marginPct"], p["stockistReach"]]],
                [{"cause": "Low detailing priority or seasonal/pack mismatch", "fieldCheck": "Confirm warehouse stock ageing before running liquidation scheme."}],
            )

    issues.sort(key=lambda x: x["priorityScore"], reverse=True)
    by_cat = {}
    high_c = med_c = low_c = 0
    cache = {}
    for it in issues:
        cache[it["id"]] = it
        by_cat[it["category"]] = by_cat.get(it["category"], 0) + 1
        if it["severity"] == "High": high_c += 1
        elif it["severity"] == "Medium": med_c += 1
        else: low_c += 1
    STATE["issues_cache"] = cache
    return issues, {"total": len(issues), "high": high_c, "medium": med_c, "low": low_c, "byCategory": by_cat}


def _compute_discrepancies(df_disc, today_dt):
    entries = []
    cache = {}
    if df_disc is None or len(df_disc) == 0:
        STATE["discrepancy_cache"] = {}
        return {"skippedGiftRows": STATE.get("skipped_gift_rows", 0), "totalEntries": 0, "byRule": {}, "entries": []}

    seen_disc_ids = {}

    def _add_disc(rule, sev, entity_key, summary, sub_df, conflict_cols, val_range, group_col=None):
        base_did = _stable_id("DSC", f"{rule}||{entity_key}")
        if base_did in seen_disc_ids:
            cnt = seen_disc_ids[base_did] + 1
            seen_disc_ids[base_did] = cnt
            did = f"{base_did}-{cnt}"
        else:
            did = base_did
            seen_disc_ids[base_did] = 1
        seen_disc_ids[did] = seen_disc_ids.get(did, 1)
        ex_rows = sub_df["_excel_row"].astype(int).tolist()
        entry = {
            "id": did,
            "rule": rule,
            "severity": sev,
            "entityKey": str(entity_key),
            "summary": summary,
            "affectedRows": int(len(sub_df)),
            "excelRows": ex_rows[:50],
            "conflictColumns": conflict_cols,
            "valueRange": str(val_range),
        }
        entries.append(entry)
        cache[did] = {
            "entry": entry,
            "excel_rows": set(ex_rows),
            "conflict_cols": conflict_cols,
            "group_col": group_col,
        }

    # 1. PTS varies within one SKU (exclude zero-qty lines)
    paid = df_disc.loc[df_disc["Qty"].fillna(0) > 0]
    if len(paid) > 0:
        sku_pts = paid.groupby("SKU")["PTS"].agg(["nunique", "min", "max"])
        bad = sku_pts.loc[sku_pts["nunique"] > 1]
        for sku_name, row in bad.iterrows():
            sub = paid.loc[paid["SKU"] == sku_name]
            _add_disc(
                "PTS varies within SKU", "High", sku_name,
                f"SKU {sku_name} billed at {int(row['nunique'])} different PTS values (₹{row['min']:,.2f} to ₹{row['max']:,.2f}).",
                sub, ["PTS"], f"₹{row['min']:,.2f} – ₹{row['max']:,.2f}", "PTS"
            )

        # 2. Purchase Rate varies within SKU
        sku_pr = df_disc.groupby("SKU")["Purchase Rate"].agg(["nunique", "min", "max"])
        bad_pr = sku_pr.loc[sku_pr["nunique"] > 1]
        for sku_name, row in bad_pr.iterrows():
            sub = df_disc.loc[df_disc["SKU"] == sku_name]
            _add_disc(
                "Purchase Rate varies within SKU", "Medium", sku_name,
                f"SKU {sku_name} shows {int(row['nunique'])} different Purchase Rates (₹{row['min']:,.2f} to ₹{row['max']:,.2f}).",
                sub, ["Purchase Rate"], f"₹{row['min']:,.2f} – ₹{row['max']:,.2f}", "Purchase Rate"
            )

        # 3. PTS below Purchase Rate
        below = paid.loc[paid["PTS"] < paid["Purchase Rate"]]
        if len(below) > 0:
            for sku_name, sub in below.groupby("SKU"):
                _add_disc(
                    "PTS below Purchase Rate", "High", sku_name,
                    f"{len(sub)} line(s) for {sku_name} have PTS below Purchase Rate.",
                    sub, ["PTS", "Purchase Rate"], f"Min diff ₹{(sub['PTS'] - sub['Purchase Rate']).min():,.2f}"
                )

    # 4. Duplicate lines
    dup_cols = ["Bill No", "Date_Str", "Stockist Name", "SKU", "Batch No", "Qty", "Free Qty", "PTS"]
    dup_mask = df_disc.duplicated(subset=dup_cols, keep=False)
    if dup_mask.any():
        dups = df_disc.loc[dup_mask]
        for key, sub in dups.groupby(["Bill No", "SKU", "Batch No"]):
            b_no, sku_n, bat = key
            _add_disc(
                "Duplicate lines", "High", f"{b_no} | {sku_n} | {bat}",
                f"Bill {b_no} repeats exact line for {sku_n} (batch {bat}) {len(sub)} times.",
                sub, ["Bill No", "SKU", "Qty", "PTS"], f"{len(sub)} copies"
            )

    # 5. One batch on several products
    bat_df = df_disc.loc[df_disc["Batch No"] != ""]
    if len(bat_df) > 0:
        b_prod = bat_df.groupby("Batch No")["Product"].nunique()
        bad_b = b_prod.loc[b_prod > 1]
        for bat_no in bad_b.index:
            sub = bat_df.loc[bat_df["Batch No"] == bat_no]
            prods = sorted(sub["Product"].unique().tolist())
            _add_disc(
                "One batch on multiple products", "High", bat_no,
                f"Batch {bat_no} appears across {len(prods)} different products ({', '.join(prods[:3])}).",
                sub, ["Batch No", "Product"], f"{len(prods)} products", "Product"
            )

    # 6. One bill with several dates or stockists
    bill_df = df_disc.loc[df_disc["Bill No"] != ""]
    if len(bill_df) > 0:
        b_chk = bill_df.groupby("Bill No").agg(d_n=("Date_Str", "nunique"), s_n=("Stockist Name", "nunique"))
        bad_bill = b_chk.loc[(b_chk["d_n"] > 1) | (b_chk["s_n"] > 1)]
        for bno, row in bad_bill.iterrows():
            sub = bill_df.loc[bill_df["Bill No"] == bno]
            ccols = []
            if row["d_n"] > 1: ccols.append("Date")
            if row["s_n"] > 1: ccols.append("Stockist Name")
            _add_disc(
                "Bill with multiple dates or stockists", "High", bno,
                f"Bill {bno} lists {int(row['d_n'])} date(s) and {int(row['s_n'])} stockist(s).",
                sub, ccols, f"{int(row['d_n'])} dates, {int(row['s_n'])} stockists"
            )

    # 7. Formula mismatch (grouped by rule type / SKU)
    mm = df_disc.loc[df_disc["_formula_mismatch"]]
    if len(mm) > 0:
        for sku_name, sub in mm.groupby("SKU"):
            ccols = []
            if sub["_mm_item"].any(): ccols.append("Item Amount")
            if sub["_mm_cogs"].any(): ccols.append("COGS")
            if sub["_mm_profit"].any(): ccols.append("Profit")
            if sub["_mm_gst"].any(): ccols.append("GST Amount")
            if sub["_mm_total"].any(): ccols.append("Total Amount")
            _add_disc(
                "Formula mismatch", "Medium", sku_name,
                f"{len(sub)} line(s) for {sku_name} differ from formula beyond tolerance in {', '.join(ccols)}.",
                sub, ccols, f"{len(sub)} row(s)"
            )

    # 8. Missing values in key columns
    key_missing_cols = ["Region", "Stockist Name", "Bill No", "Date_Str", "Product", "Qty", "PTS"]
    miss_mask = pd.Series(False, index=df_disc.index)
    for col in key_missing_cols:
        if col in TEXT_COLS or col == "Date_Str":
            miss_mask |= (df_disc[col].fillna("").astype(str).str.strip() == "")
        else:
            miss_mask |= df_disc[col].isna()
    miss_df = df_disc.loc[miss_mask]
    if len(miss_df) > 0:
        for col in key_missing_cols:
            if col in TEXT_COLS or col == "Date_Str":
                sub = miss_df.loc[miss_df[col].fillna("").astype(str).str.strip() == ""]
            else:
                sub = miss_df.loc[miss_df[col].isna()]
            if len(sub) > 0:
                disp = "Date" if col == "Date_Str" else col
                _add_disc(
                    "Missing key values", "Medium", f"Missing {disp}",
                    f"{len(sub)} row(s) are missing {disp}.",
                    sub, [disp], f"{len(sub)} blank(s)"
                )

    # 9. Future dates (relative to today_dt)
    real_today = pd.Timestamp(date.today())
    if (df_disc["_date"] > real_today + pd.Timedelta(days=1)).any():
        fut = df_disc.loc[df_disc["_date"] > real_today + pd.Timedelta(days=1)]
        _add_disc(
            "Future dates", "Low", "Beyond system today",
            f"{len(fut)} row(s) carry bill dates later than {date.today().isoformat()}.",
            fut, ["Date"], f"Up to {fut['_date'].max().strftime('%Y-%m-%d')}"
        )

    by_rule = {}
    for e in entries:
        by_rule[e["rule"]] = by_rule.get(e["rule"], 0) + 1
    STATE["discrepancy_cache"] = cache
    entries.sort(key=lambda x: (0 if x["severity"] == "High" else (1 if x["severity"] == "Medium" else 2), -x["affectedRows"]))
    return {
        "skippedGiftRows": int(STATE.get("skipped_gift_rows", 0)),
        "totalEntries": len(entries),
        "byRule": by_rule,
        "entries": entries,
    }


def inspect_discrepancy(entry_id):
    meta = STATE["discrepancy_cache"].get(entry_id)
    if not meta:
        return _dumps_safe({"error": f"Discrepancy {entry_id} not found."})
    df_disc = STATE["df_disc_base"]
    sub = df_disc.loc[df_disc["_excel_row"].isin(meta["excel_rows"])].copy()
    group_col = meta.get("group_col")
    if group_col and group_col in sub.columns:
        sub = sub.sort_values(group_col)
    else:
        sub = sub.sort_values("_excel_row")
    headers = EXPECTED_COLS
    rows = []
    for rec in sub.to_dict("records"):
        cells = []
        for col in headers:
            v = rec.get(col)
            if col == "Date":
                v = rec.get("Date_Str") or str(v or "")
            elif isinstance(v, float) and (math.isnan(v) or math.isinf(v)):
                v = None
            elif isinstance(v, (np.floating, np.integer)):
                v = float(v) if isinstance(v, np.floating) else int(v)
            cells.append(v)
        gt = str(rec.get(group_col, "")) if group_col else "Affected row"
        rows.append({
            "excelRow": int(rec["_excel_row"]),
            "cells": cells,
            "conflictCols": meta["conflict_cols"],
            "groupTag": gt,
        })
    return _dumps_safe({"entry": meta["entry"], "headers": headers, "rows": rows[:300]})


def build_dashboard_bundle(filters_json="{}", settings_json="{}"):
    t0 = time.perf_counter()
    timings = {}
    df_all = STATE["df_clean"]
    cleaning = STATE["cleaning"]
    if df_all is None or cleaning is None:
        return {"error": "No dataset loaded."}

    filters = json.loads(filters_json) if filters_json else {}
    settings = json.loads(settings_json) if settings_json else {}
    thresholds = settings.get("thresholds", STATE.get("thresholds", {}))
    if settings.get("regionCoords"):
        for item in settings["regionCoords"]:
            rk = str(item.get("region", "")).strip().lower()
            lat = _safe_num(item.get("lat"))
            lng = _safe_num(item.get("lng"))
            if rk and lat is not None and lng is not None:
                STATE["region_coords"][rk] = (lat, lng, "custom")

    df_filt = _apply_filters(df_all, filters)
    df_sales = _active_sales_df(df_filt)
    today_dt = datetime.strptime(cleaning["todayDate"], "%Y-%m-%d").date()

    ts = time.perf_counter()
    monthly = _compute_monthly_table(df_sales, cleaning)
    quarterly = _compute_quarterly_table(monthly)
    kpis = _compute_kpis(df_sales, monthly, cleaning)
    timings["kpis_trends_ms"] = round((time.perf_counter() - ts) * 1000, 1)

    ts = time.perf_counter()
    forecast = _fit_forecast(monthly, float(thresholds.get("forecastTargetInr", 0)))
    timings["forecast_ms"] = round((time.perf_counter() - ts) * 1000, 1)

    ts = time.perf_counter()
    regions, reg_heatmap = _compute_regions(df_sales, monthly, STATE["region_coords"])
    products, packs, batches = _compute_products(df_sales, monthly)
    stockists = _compute_stockists(df_sales, today_dt, thresholds)
    timings["entities_ms"] = round((time.perf_counter() - ts) * 1000, 1)

    ts = time.perf_counter()
    pairs = _compute_bought_together(df_sales)
    ws = _compute_white_space(df_sales, today_dt, thresholds)
    issues, issue_counts = _compute_issues(df_sales, monthly, regions, products, stockists, pairs, thresholds)
    timings["issues_ws_ms"] = round((time.perf_counter() - ts) * 1000, 1)

    ts = time.perf_counter()
    discrepancies = _compute_discrepancies(STATE["df_disc_base"], today_dt)
    timings["discrepancies_ms"] = round((time.perf_counter() - ts) * 1000, 1)

    # Profit waterfall
    waterfall = [
        {"name": "Net Sales", "value": kpis["netSales"], "kind": "start"},
        {"name": "COGS (incl. free)", "value": -kpis["cogs"], "kind": "sub"},
        {"name": "Gross Profit", "value": kpis["grossProfit"], "kind": "total"},
        {"name": "GST", "value": kpis["gstAmount"], "kind": "add"},
        {"name": "Billed Value", "value": round(kpis["netSales"] + kpis["gstAmount"], 2), "kind": "total"},
    ]

    # Region coords export list (showing mapped & unmapped)
    all_regs = sorted([r for r in df_all["Region"].unique().tolist() if r])
    region_coords_list = []
    for rname in all_regs:
        rk = rname.strip().lower()
        if rk in STATE["region_coords"]:
            la, ln, src = STATE["region_coords"][rk]
            region_coords_list.append({"region": rname, "lat": la, "lng": ln, "source": src})
        else:
            region_coords_list.append({"region": rname, "lat": None, "lng": None, "source": "unmapped"})

    # Filter options
    months_opts = [{"value": m["month"], "label": m["label"]} for m in _compute_monthly_table(_active_sales_df(df_all), cleaning)]
    q_opts = [{"value": q, "label": q} for q in ["Q1", "Q2", "Q3", "Q4"]]
    filter_options = {
        "periods": q_opts + months_opts,
        "regions": all_regs,
        "stockists": sorted([s for s in df_all["Stockist Name"].unique().tolist() if s]),
        "products": sorted([p for p in df_all["Product"].unique().tolist() if p]),
        "packs": sorted([p for p in df_all["Pack"].unique().tolist() if p]),
        "lineTypes": sorted([(lt if lt else "(Blank)") for lt in df_all["Line Type"].unique().tolist()]),
    }

    timings["total_bundle_ms"] = round((time.perf_counter() - t0) * 1000, 1)

    bundle = {
        "cleaning": cleaning,
        "filterOptions": filter_options,
        "kpis": kpis,
        "monthly": monthly,
        "quarterly": quarterly,
        "profitWaterfall": waterfall,
        "topSkus": products[:10],
        "bottomSkus": sorted(products, key=lambda x: x["sales"])[:10],
        "topStockists": stockists[:10],
        "forecast": forecast,
        "regions": regions,
        "regionSkuHeatmap": reg_heatmap,
        "products": products,
        "packs": packs,
        "batches": batches,
        "stockists": stockists,
        "boughtTogether": pairs,
        "issues": issues,
        "issueCounts": issue_counts,
        "whiteSpace": ws,
        "discrepancies": discrepancies,
        "regionCoords": region_coords_list,
        "tokenDefaults": {"usedThisMonth": 0},
        "timings": timings,
    }
    STATE["last_bundle"] = bundle
    return bundle


def get_region_bills(region_name, limit=100):
    df = _active_sales_df(STATE["df_clean"])
    sub = df.loc[df["Region"] == region_name]
    g = sub.groupby(["Bill No", "Date_Str", "Stockist Name"], sort=False).agg(
        lines=("SKU", "count"),
        qty=("Qty", "sum"),
        freeQty=("Free Qty", "sum"),
        sales=("Item Amount", "sum"),
        profit=("Profit", "sum"),
        total=("Total Amount", "sum"),
    ).reset_index().sort_values("Date_Str", ascending=False).head(int(limit))
    rows = []
    for r in g.to_dict("records"):
        s = float(r["sales"] or 0.0)
        p = float(r["profit"] or 0.0)
        rows.append({
            "billNo": r["Bill No"],
            "date": r["Date_Str"],
            "stockist": r["Stockist Name"],
            "lines": int(r["lines"]),
            "qty": round(float(r["qty"]), 2),
            "freeQty": round(float(r["freeQty"]), 2),
            "sales": round(s, 2),
            "profit": round(p, 2),
            "marginPct": round((p / s * 100.0) if s != 0 else 0.0, 1),
            "total": round(float(r["total"]), 2),
        })
    return _dumps_safe(rows)


def get_entity_360(entity_type, entity_name):
    df_all = STATE["df_clean"]
    cleaning = STATE["cleaning"]
    if df_all is None:
        return _dumps_safe({"error": "No data loaded."})
    df_sales = _active_sales_df(df_all)
    if entity_type == "product":
        sub = df_sales.loc[df_sales["SKU"] == entity_name]
        if len(sub) == 0:
            return _dumps_safe({"error": f"SKU '{entity_name}' not found."})
        monthly = _compute_monthly_table(sub, cleaning)
        forecast = _fit_forecast(monthly, 0)
        kpis = _compute_kpis(sub, monthly, cleaning)
        reg_mix = sub.groupby("Region").agg(sales=("Item Amount", "sum"), profit=("Profit", "sum"), qty=("Qty", "sum"), free=("Free Qty", "sum"), stockists=("Stockist Name", "nunique")).reset_index().sort_values("sales", ascending=False)
        st_mix = sub.groupby("Stockist Name").agg(region=("Region", "first"), sales=("Item Amount", "sum"), profit=("Profit", "sum"), qty=("Qty", "sum"), free=("Free Qty", "sum"), pts=("PTS", "median"), bills=("Bill No", "nunique")).reset_index().sort_values("sales", ascending=False).head(30)
        rate_hist = sub.groupby("_month").agg(pts=("PTS", "median"), pr=("Purchase Rate", "median"), free=("Free Qty", "sum"), qty=("Qty", "sum")).reset_index().sort_values("_month")
        rel_issues = [it for it in STATE["issues_cache"].values() if it.get("sku") == entity_name]
        rel_ws = [w for w in STATE.get("whitespace_cache", []) if w.get("sku") == entity_name]
        return _dumps_safe({
            "type": "product",
            "name": entity_name,
            "kpis": kpis,
            "monthly": monthly,
            "forecast": forecast,
            "regionMix": [{"region": r["Region"], "sales": round(float(r["sales"]), 2), "profit": round(float(r["profit"]), 2), "marginPct": round(float(r["profit"]) / float(r["sales"]) * 100, 1) if r["sales"] else 0, "qty": round(float(r["qty"]), 1), "free": round(float(r["free"]), 1), "stockists": int(r["stockists"])} for r in reg_mix.to_dict("records")],
            "stockistMix": [{"stockist": r["Stockist Name"], "region": r["region"], "sales": round(float(r["sales"]), 2), "profit": round(float(r["profit"]), 2), "qty": round(float(r["qty"]), 1), "free": round(float(r["free"]), 1), "pts": round(float(r["pts"] or 0), 2), "bills": int(r["bills"])} for r in st_mix.to_dict("records")],
            "rateHistory": [{"month": _month_label(r["_month"]), "pts": round(float(r["pts"] or 0), 2), "purchaseRate": round(float(r["pr"] or 0), 2), "schemeRatioPct": round(float(r["free"]) / float(r["qty"]) * 100, 1) if r["qty"] else 0} for r in rate_hist.to_dict("records")],
            "issues": rel_issues[:12],
            "whiteSpace": rel_ws[:10],
        })
    else:
        sub = df_sales.loc[df_sales["Region"] == entity_name]
        if len(sub) == 0:
            return _dumps_safe({"error": f"Region '{entity_name}' not found."})
        monthly = _compute_monthly_table(sub, cleaning)
        forecast = _fit_forecast(monthly, 0)
        kpis = _compute_kpis(sub, monthly, cleaning)
        sku_mix = sub.groupby("SKU").agg(sales=("Item Amount", "sum"), profit=("Profit", "sum"), qty=("Qty", "sum"), free=("Free Qty", "sum"), stockists=("Stockist Name", "nunique")).reset_index().sort_values("sales", ascending=False).head(30)
        st_mix = sub.groupby("Stockist Name").agg(sales=("Item Amount", "sum"), profit=("Profit", "sum"), qty=("Qty", "sum"), free=("Free Qty", "sum"), bills=("Bill No", "nunique"), skus=("SKU", "nunique")).reset_index().sort_values("sales", ascending=False).head(30)
        rate_hist = sub.groupby("_month").agg(free=("Free Qty", "sum"), qty=("Qty", "sum"), sales=("Item Amount", "sum"), profit=("Profit", "sum")).reset_index().sort_values("_month")
        rel_issues = [it for it in STATE["issues_cache"].values() if it.get("region") == entity_name]
        rel_ws = [w for w in STATE.get("whitespace_cache", []) if w.get("region") == entity_name]
        return _dumps_safe({
            "type": "region",
            "name": entity_name,
            "kpis": kpis,
            "monthly": monthly,
            "forecast": forecast,
            "skuMix": [{"sku": r["SKU"], "sales": round(float(r["sales"]), 2), "profit": round(float(r["profit"]), 2), "marginPct": round(float(r["profit"]) / float(r["sales"]) * 100, 1) if r["sales"] else 0, "qty": round(float(r["qty"]), 1), "free": round(float(r["free"]), 1), "stockists": int(r["stockists"])} for r in sku_mix.to_dict("records")],
            "stockistMix": [{"stockist": r["Stockist Name"], "sales": round(float(r["sales"]), 2), "profit": round(float(r["profit"]), 2), "qty": round(float(r["qty"]), 1), "free": round(float(r["free"]), 1), "bills": int(r["bills"]), "skus": int(r["skus"])} for r in st_mix.to_dict("records")],
            "rateHistory": [{"month": _month_label(r["_month"]), "marginPct": round(float(r["profit"]) / float(r["sales"]) * 100, 1) if r["sales"] else 0, "schemeRatioPct": round(float(r["free"]) / float(r["qty"]) * 100, 1) if r["qty"] else 0} for r in rate_hist.to_dict("records")],
            "issues": rel_issues[:12],
            "whiteSpace": rel_ws[:10],
        })


# ========================
# SHARED AI DATA ACCESS TOOLS (strictly validated, no eval/SQL)
# ========================
def _apply_filter_tree(df, tree):
    if not tree or not isinstance(tree, dict):
        return df
    logic = str(tree.get("logic", "AND")).upper()
    conditions = tree.get("conditions", [])
    if not conditions:
        return df

    allowed_cols = set(list(df.columns))
    col_map = {c.lower(): c for c in allowed_cols}
    col_map.update({"sku": "SKU", "month": "_month", "quarter": "_quarter", "date": "Date_Str", "stockist": "Stockist Name", "product": "Product", "region": "Region", "bill": "Bill No", "batch": "Batch No", "qty": "Qty", "free": "Free Qty", "free_qty": "Free Qty", "pts": "PTS", "sales": "Item Amount", "profit": "Profit", "line_type": "Line Type", "pack": "Pack", "role": "_role"})

    masks = []
    for cond in conditions:
        if not isinstance(cond, dict):
            continue
        if "conditions" in cond:
            sub_df = _apply_filter_tree(df, cond)
            masks.append(df.index.isin(sub_df.index))
            continue
        raw_col = str(cond.get("col", "")).strip()
        col = col_map.get(raw_col.lower(), raw_col)
        if col not in allowed_cols:
            continue
        op = str(cond.get("op", "eq")).lower()
        val = cond.get("val")
        ser = df[col]
        if op == "eq":
            if ser.dtype == object:
                m = ser.fillna("").astype(str).str.lower() == str(val or "").strip().lower()
            else:
                m = ser == _safe_num(val, np.nan)
        elif op == "neq":
            if ser.dtype == object:
                m = ser.fillna("").astype(str).str.lower() != str(val or "").strip().lower()
            else:
                m = ser != _safe_num(val, np.nan)
        elif op == "contains":
            m = ser.fillna("").astype(str).str.contains(str(val or ""), case=False, na=False, regex=False)
        elif op == "not_contains":
            m = ~ser.fillna("").astype(str).str.contains(str(val or ""), case=False, na=False, regex=False)
        elif op == "gt":
            m = pd.to_numeric(ser, errors="coerce") > float(val)
        elif op == "gte":
            m = pd.to_numeric(ser, errors="coerce") >= float(val)
        elif op == "lt":
            m = pd.to_numeric(ser, errors="coerce") < float(val)
        elif op == "lte":
            m = pd.to_numeric(ser, errors="coerce") <= float(val)
        elif op == "in" and isinstance(val, list):
            low = [str(v).lower() for v in val]
            m = ser.fillna("").astype(str).str.lower().isin(low)
        elif op == "not_in" and isinstance(val, list):
            low = [str(v).lower() for v in val]
            m = ~ser.fillna("").astype(str).str.lower().isin(low)
        elif op == "is_null":
            m = ser.isna() | (ser.astype(str).str.strip() == "")
        elif op == "not_null":
            m = ser.notna() & (ser.astype(str).str.strip() != "")
        else:
            continue
        masks.append(m.fillna(False))

    if not masks:
        return df
    combined = masks[0]
    for m in masks[1:]:
        combined = (combined | m) if logic == "OR" else (combined & m)
    return df.loc[combined]


def _resolve_entity_col(entity):
    return {
        "product": "Product",
        "pack": "Pack",
        "stockist": "Stockist Name",
        "region": "Region",
        "bill": "Bill No",
        "batch": "Batch No",
    }.get(str(entity).lower(), "Product")


def run_tool(name, args_json):
    args = json.loads(args_json) if args_json else {}
    df_all = STATE["df_clean"]
    cleaning = STATE["cleaning"]
    if df_all is None:
        return _dumps_safe({"error": "No dataset loaded."})
    df_sales = _active_sales_df(df_all)

    if name == "get_schema":
        return _dumps_safe({
            "columns": EXPECTED_COLS + ["SKU", "Date_Str", "_month", "_quarter"],
            "rows": int(len(df_all)),
            "dateRange": [cleaning["dateMin"], cleaning["dateMax"]],
            "fy": cleaning["fyLabel"],
            "mtdMonth": cleaning["mtdMonth"],
            "regions": sorted(df_all["Region"].unique().tolist())[:30],
            "productsCount": int(df_all["Product"].nunique()),
            "skusCount": int(df_all["SKU"].nunique()),
            "stockistsCount": int(df_all["Stockist Name"].nunique()),
            "lineTypes": [x["value"] for x in cleaning["lineTypesFound"]],
        })

    if name == "find_names":
        col = _resolve_entity_col(args.get("entity", "product"))
        q = str(args.get("query", "")).strip()
        lim = min(int(args.get("limit", 10)), 25)
        vals = sorted([str(v) for v in df_all[col].dropna().unique().tolist() if v])
        contains = [v for v in vals if q.lower() in v.lower()]
        if len(contains) >= lim:
            return _dumps_safe({"matches": contains[:lim]})
        close = get_close_matches(q, vals, n=lim, cutoff=0.45)
        seen = set(contains)
        out = contains + [c for c in close if c not in seen]
        return _dumps_safe({"matches": out[:lim]})

    if name == "query_data":
        sub = _apply_filter_tree(df_all, args.get("filters"))
        group_by = args.get("group_by") or []
        col_alias = {"sku": "SKU", "product": "Product", "pack": "Pack", "region": "Region", "stockist": "Stockist Name", "month": "_month", "quarter": "_quarter", "bill": "Bill No", "batch": "Batch No", "line_type": "Line Type"}
        g_cols = [col_alias.get(str(g).lower(), g) for g in group_by if col_alias.get(str(g).lower(), g) in sub.columns]
        metrics = args.get("metrics") or ["sales", "gross_profit", "margin_pct", "qty", "free_qty", "bills"]
        lim = min(max(int(args.get("limit", 20)), 1), 100)

        def _agg_frame(frame, grp_cols):
            if grp_cols:
                a = frame.groupby(grp_cols, sort=False).agg(
                    sales=("Item Amount", "sum"),
                    gross_profit=("Profit", "sum"),
                    cogs=("COGS", "sum"),
                    gst=("GST Amount", "sum"),
                    total=("Total Amount", "sum"),
                    qty=("Qty", "sum"),
                    free_qty=("Free Qty", "sum"),
                    scheme_cost=("_scheme_cost", "sum"),
                    bills=("Bill No", "nunique"),
                    stockists=("Stockist Name", "nunique"),
                    products=("SKU", "nunique"),
                    pts_avg=("PTS", "mean"),
                    rate_avg=("Purchase Rate", "mean"),
                ).reset_index()
            else:
                a = pd.DataFrame([{
                    "sales": frame["Item Amount"].sum(),
                    "gross_profit": frame["Profit"].sum(),
                    "cogs": frame["COGS"].sum(),
                    "gst": frame["GST Amount"].sum(),
                    "total": frame["Total Amount"].sum(),
                    "qty": frame["Qty"].sum(),
                    "free_qty": frame["Free Qty"].sum(),
                    "scheme_cost": frame["_scheme_cost"].sum(),
                    "bills": frame["Bill No"].nunique(),
                    "stockists": frame["Stockist Name"].nunique(),
                    "products": frame["SKU"].nunique(),
                    "pts_avg": frame["PTS"].mean(),
                    "rate_avg": frame["Purchase Rate"].mean(),
                }])
            a["margin_pct"] = np.where(a["sales"] != 0, a["gross_profit"] / a["sales"] * 100.0, 0.0)
            a["scheme_ratio"] = np.where(a["qty"] > 0, a["free_qty"] / a["qty"] * 100.0, 0.0)
            return a

        agg_df = _agg_frame(sub, g_cols)
        sort_by = str(args.get("sort_by", "sales")).lower()
        sort_asc = str(args.get("sort_dir", "desc")).lower() == "asc"
        if sort_by in agg_df.columns:
            agg_df = agg_df.sort_values(sort_by, ascending=sort_asc)

        valid_metrics = [m for m in metrics if m in agg_df.columns] or ["sales", "gross_profit", "margin_pct", "qty", "free_qty", "bills"]
        out_cols = g_cols + valid_metrics
        total_n = int(len(agg_df))
        head_df = agg_df.head(lim)
        others = None
        if total_n > lim:
            tail = agg_df.iloc[lim:]
            others = {}
            for m in valid_metrics:
                if m in ("sales", "gross_profit", "cogs", "gst", "total", "qty", "free_qty", "scheme_cost"):
                    others[m] = round(float(tail[m].sum()), 2)
        rows = []
        for rec in head_df[out_cols].to_dict("records"):
            row = []
            for c in out_cols:
                v = rec[c]
                if isinstance(v, (float, np.floating)):
                    row.append(round(float(v), 2) if not math.isnan(float(v)) else 0)
                elif isinstance(v, (int, np.integer)):
                    row.append(int(v))
                else:
                    row.append(str(v))
            rows.append(row)
        return _dumps_safe({"headers": out_cols, "rows": rows, "totalRows": total_n, "others": others})

    if name == "get_rows":
        sub = _apply_filter_tree(df_all, args.get("filters"))
        page = max(int(args.get("page", 1)), 1)
        ps = min(max(int(args.get("page_size", 20)), 1), 50)
        total = int(len(sub))
        start = (page - 1) * ps
        slice_df = sub.iloc[start:start + ps]
        cols = ["_excel_row", "Date_Str", "Region", "Stockist Name", "Bill No", "SKU", "Batch No", "Line Type", "Qty", "Free Qty", "PTS", "Item Amount", "Profit"]
        rows = []
        for rec in slice_df[cols].to_dict("records"):
            rows.append([round(float(rec[c]), 2) if isinstance(rec[c], (float, np.floating)) and not math.isnan(float(rec[c])) else (int(rec[c]) if isinstance(rec[c], (int, np.integer)) else str(rec[c] or "")) for c in cols])
        return _dumps_safe({"headers": cols, "rows": rows, "totalRows": total, "page": page})

    if name == "compare_periods":
        pa = str(args.get("period_a", ""))
        pb = str(args.get("period_b", ""))
        gb = args.get("group_by")
        sub = _apply_filter_tree(df_sales, args.get("filters"))
        def _slice_p(p):
            if p in ("Q1", "Q2", "Q3", "Q4"):
                return sub.loc[sub["_quarter"] == p]
            return sub.loc[sub["_month"] == p]
        dfa, dfb = _slice_p(pa), _slice_p(pb)
        da, _, _ = _month_days_info(pa, cleaning) if re.match(r"^\d{4}-\d{2}$", pa) else (max(int(dfa["_date"].nunique()), 1), 90, False)
        db, _, _ = _month_days_info(pb, cleaning) if re.match(r"^\d{4}-\d{2}$", pb) else (max(int(dfb["_date"].nunique()), 1), 90, False)
        if gb and gb in ("Region", "SKU", "Product", "Stockist Name"):
            ga = dfa.groupby(gb).agg(sa=("Item Amount", "sum"), pa=("Profit", "sum"), qa=("Qty", "sum"))
            gb_df = dfb.groupby(gb).agg(sb=("Item Amount", "sum"), pb=("Profit", "sum"), qb=("Qty", "sum"))
            m = ga.join(gb_df, how="outer").fillna(0.0)
            m["diff_sales"] = m["sb"] - m["sa"]
            m = m.sort_values("diff_sales").head(15)
            rows = [[idx, round(r["sa"], 2), round(r["sb"], 2), round(r["pa"], 2), round(r["pb"], 2), round(r["sb"] - r["sa"], 2)] for idx, r in m.iterrows()]
            return _dumps_safe({"period_a": pa, "period_b": pb, "headers": [gb, "sales_a", "sales_b", "profit_a", "profit_b", "sales_diff"], "rows": rows})
        return _dumps_safe({
            "period_a": {"label": pa, "days": da, "sales": round(float(dfa["Item Amount"].sum()), 2), "dailySales": round(float(dfa["Item Amount"].sum()) / max(da, 1), 2), "profit": round(float(dfa["Profit"].sum()), 2), "dailyProfit": round(float(dfa["Profit"].sum()) / max(da, 1), 2), "qty": round(float(dfa["Qty"].sum()), 1), "free": round(float(dfa["Free Qty"].sum()), 1), "bills": int(dfa["Bill No"].nunique())},
            "period_b": {"label": pb, "days": db, "sales": round(float(dfb["Item Amount"].sum()), 2), "dailySales": round(float(dfb["Item Amount"].sum()) / max(db, 1), 2), "profit": round(float(dfb["Profit"].sum()), 2), "dailyProfit": round(float(dfb["Profit"].sum()) / max(db, 1), 2), "qty": round(float(dfb["Qty"].sum()), 1), "free": round(float(dfb["Free Qty"].sum()), 1), "bills": int(dfb["Bill No"].nunique())},
        })

    if name == "product_profile":
        return get_entity_360("product", str(args.get("sku", "")))

    if name == "region_profile":
        return get_entity_360("region", str(args.get("region", "")))

    if name == "stockist_profile":
        st_name = str(args.get("stockist", ""))
        b = STATE.get("last_bundle") or {}
        st = next((x for x in b.get("stockists", []) if x["stockist"].lower() == st_name.lower()), None)
        sub = df_sales.loc[df_sales["Stockist Name"].str.lower() == st_name.lower()]
        top_skus = sub.groupby("SKU").agg(sales=("Item Amount", "sum"), profit=("Profit", "sum"), qty=("Qty", "sum")).reset_index().sort_values("sales", ascending=False).head(15)
        return _dumps_safe({"profile": st, "topSkus": top_skus.round(2).to_dict("records")})

    if name == "issue_details":
        it = STATE["issues_cache"].get(str(args.get("issue_id", "")))
        return _dumps_safe(it if it else {"error": "Issue ID not found."})

    if name == "white_space":
        reg = args.get("region")
        sku = args.get("sku")
        lim = min(int(args.get("limit", 15)), 40)
        ws = STATE.get("whitespace_cache", [])
        if reg: ws = [w for w in ws if w["region"].lower() == str(reg).lower()]
        if sku: ws = [w for w in ws if str(sku).lower() in w["sku"].lower()]
        return _dumps_safe(ws[:lim])

    if name == "forecast":
        sub = df_sales
        if args.get("region"): sub = sub.loc[sub["Region"].str.lower() == str(args["region"]).lower()]
        if args.get("sku"): sub = sub.loc[sub["SKU"].str.lower().str.contains(str(args["sku"]).lower(), na=False, regex=False)]
        m = _compute_monthly_table(sub, cleaning)
        return _dumps_safe(_fit_forecast(m, 0))

    if name == "bought_together":
        b = STATE.get("last_bundle") or {}
        pairs = b.get("boughtTogether", [])
        sku = args.get("sku")
        lim = min(int(args.get("limit", 15)), 40)
        if sku:
            pairs = [p for p in pairs if str(sku).lower() in p["skuA"].lower() or str(sku).lower() in p["skuB"].lower()]
        return _dumps_safe(pairs[:lim])

    if name == "scheme_economics":
        return compute_scheme_comparison(
            str(args.get("sku", "")),
            _safe_num(args.get("current_free_ratio")),
            float(args.get("proposed_free_ratio", 0.0)),
            _safe_num(args.get("base_qty")),
            _safe_num(args.get("proposed_pts")),
        )

    if name == "calculate":
        op = str(args.get("op", ""))
        vals = [float(x) for x in (args.get("args") or [])]
        if op == "sum": return _dumps_safe({"result": round(sum(vals), 4)})
        if op == "diff" and len(vals) >= 2: return _dumps_safe({"result": round(vals[0] - vals[1], 4)})
        if op == "mul" and len(vals) >= 2: return _dumps_safe({"result": round(vals[0] * vals[1], 4)})
        if op == "div" and len(vals) >= 2: return _dumps_safe({"result": round(vals[0] / vals[1], 4) if vals[1] != 0 else None})
        if op == "pct_change" and len(vals) >= 2: return _dumps_safe({"result": round((vals[1] - vals[0]) / abs(vals[0]) * 100.0, 2) if vals[0] != 0 else None})
        if op == "margin_pct" and len(vals) >= 2: return _dumps_safe({"result": round(vals[0] / vals[1] * 100.0, 2) if vals[1] != 0 else None})
        if op == "scheme_break_even" and len(vals) >= 5:
            old_q, pts, cost, f1, f2 = vals[:5]
            d1 = pts - cost * (1 + f1)
            d2 = pts - cost * (1 + f2)
            if d2 <= 0:
                return _dumps_safe({"error": "Proposed scheme gives zero or negative unit profit."})
            return _dumps_safe({"result": round(old_q * d1 / d2, 2)})
        return _dumps_safe({"error": "Invalid calculation arguments."})

    return _dumps_safe({"error": f"Unknown tool: {name}"})


def compute_scheme_comparison(sku_query, current_f=None, proposed_f=0.0, base_qty=None, proposed_pts=None):
    df = _active_sales_df(STATE["df_clean"])
    sub = df.loc[df["SKU"].str.lower() == str(sku_query).lower()]
    if len(sub) == 0:
        sub = df.loc[df["SKU"].str.lower().str.contains(str(sku_query).lower(), na=False, regex=False)]
    if len(sub) == 0:
        return _dumps_safe({"error": f"SKU '{sku_query}' not found in dataset."})

    sku_name = sub["SKU"].iloc[0]
    paid = sub.loc[sub["Qty"] > 0]
    pts = float(proposed_pts) if proposed_pts is not None else float(paid["PTS"].median() if len(paid) else sub["PTS"].median())
    cost = float(sub["Purchase Rate"].median())
    q0 = float(base_qty) if (base_qty is not None and base_qty > 0) else float(max(sub["Qty"].sum(), 1.0))
    f1 = float(current_f) if current_f is not None else (float(sub["Free Qty"].sum()) / max(float(sub["Qty"].sum()), 1.0))
    f2 = float(proposed_f)

    def _calc(q, f):
        free_q = q * f
        sales = q * pts
        cogs = (q + free_q) * cost
        sch_cost = free_q * cost
        gp = sales - cogs
        margin = (gp / sales * 100.0) if sales > 0 else 0.0
        return {
            "paidQty": round(q, 1),
            "freeQty": round(free_q, 1),
            "sales": round(sales, 2),
            "schemeCost": round(sch_cost, 2),
            "cogs": round(cogs, 2),
            "grossProfit": round(gp, 2),
            "marginPct": round(margin, 2),
        }

    curr = _calc(q0, f1)
    prop = _calc(q0, f2)
    denom1 = pts - cost * (1.0 + f1)
    denom2 = pts - cost * (1.0 + f2)
    be_qty = None
    be_lift = None
    err = None
    if denom1 <= 0:
        err = "Current scheme unit profit is zero or negative; break-even formula cannot be applied."
    elif denom2 <= 0:
        err = f"Proposed free ratio ({f2*100:.1f}%) makes unit profit zero or negative (PTS ₹{pts:.2f} ≤ effective cost ₹{cost*(1+f2):.2f}). Rejected."
    else:
        be_qty = round(q0 * denom1 / denom2, 1)
        be_lift = round((be_qty - q0) / max(q0, 1.0) * 100.0, 1)

    return _dumps_safe({
        "sku": sku_name,
        "baseQty": round(q0, 1),
        "pts": round(pts, 2),
        "purchaseRate": round(cost, 2),
        "currentFreeRatio": round(f1, 4),
        "proposedFreeRatio": round(f2, 4),
        "current": curr,
        "proposed": prop,
        "breakEvenQty": be_qty,
        "breakEvenVolumeLiftPct": be_lift,
        "error": err,
    })


# ========================
# PYTHON-FIRST GLOBAL SEARCH PARSER (zero AI tokens)
# ========================
def parse_and_run_search(query, prev_plan_json=None, cutoffs_json=None):
    df_all = STATE["df_clean"]
    cleaning = STATE["cleaning"]
    if df_all is None:
        return _dumps_safe({"handled": True, "error": "No dataset loaded yet."})

    q_raw = str(query or "").strip()
    ql = q_raw.lower()
    cutoffs = json.loads(cutoffs_json) if cutoffs_json else {}
    high_q = float(cutoffs.get("highPct", 75)) / 100.0
    low_q = float(cutoffs.get("lowPct", 25)) / 100.0

    # Open analytical / Hindi-English / "why" / "what should" questions -> route to AI (Step 2)
    ai_triggers = ["why ", "why?", "how to", "how do", "what should", "recommend", "strategy", "explain why", "kyu", "kyun", "kaise", "kya kare", "batao", "suggest"]
    if any(t in ql for t in ai_triggers):
        return _dumps_safe({"handled": False, "reason": "Open analytical question requiring AI explanation."})

    prev_plan = json.loads(prev_plan_json) if prev_plan_json else {}
    rules_used = []
    df_work = df_all.copy()

    # Check for follow-up filter e.g. "only in Delhi"
    is_followup = ql.startswith("only ") or ql.startswith("in ") or ql.startswith("and ") or ql.startswith("excluding ")
    if not is_followup:
        prev_plan = {}

    # Detect exact entities via matching against unique values
    regions = sorted([r for r in df_all["Region"].unique().tolist() if r])
    products = sorted([p for p in df_all["Product"].unique().tolist() if p])
    skus = sorted([s for s in df_all["SKU"].unique().tolist() if s])
    stockists = sorted([s for s in df_all["Stockist Name"].unique().tolist() if s])

    matched_region = next((r for r in regions if r.lower() in ql), prev_plan.get("region"))
    matched_stockist = next((s for s in stockists if len(s) >= 4 and s.lower() in ql), prev_plan.get("stockist"))
    # Match longest product/SKU token first
    matched_sku = None
    for s in sorted(skus, key=len, reverse=True):
        if s.lower() in ql:
            matched_sku = s
            break
    matched_product = None
    if not matched_sku:
        for p in sorted(products, key=len, reverse=True):
            tok = p.lower()
            if tok in ql:
                matched_product = p
                break
        # Try first word token match like "MUPSIN" or "DIPLOT-P"
        if not matched_product:
            for p in products:
                first = p.split()[0].lower()
                if len(first) >= 4 and re.search(r"\b" + re.escape(first) + r"\b", ql):
                    matched_product = p
                    break
    if not matched_product and not matched_sku and is_followup:
        matched_product = prev_plan.get("product")
        matched_sku = prev_plan.get("sku")

    # Apply period match (Q1-Q4 or month name)
    month_map = {"apr": "-04", "may": "-05", "jun": "-06", "jul": "-07", "aug": "-08", "sep": "-09", "oct": "-10", "nov": "-11", "dec": "-12", "jan": "-01", "feb": "-02", "mar": "-03"}
    matched_period = prev_plan.get("period")
    for q_tok in ("q1", "q2", "q3", "q4"):
        if re.search(r"\b" + q_tok + r"\b", ql):
            matched_period = q_tok.upper()
    for m_tok, m_num in month_map.items():
        if re.search(r"\b" + m_tok + r"\w*\b", ql):
            cand = [m for m in df_all["_month"].unique().tolist() if m.endswith(m_num)]
            if cand:
                matched_period = cand[-1]

    # Pattern A: "bills where X was only free" / free-only query
    if "only free" in ql or "free only" in ql or ("free" in ql and "bill" in ql):
        sub = df_work.loc[(df_work["Qty"].fillna(0) == 0) & (df_work["Free Qty"].fillna(0) > 0)]
        rules_used.append("Free-only rule: Qty == 0 AND Free Qty > 0")
        if matched_sku:
            sub = sub.loc[sub["SKU"] == matched_sku]
            rules_used.append(f"SKU = {matched_sku}")
        elif matched_product:
            sub = sub.loc[sub["Product"].str.contains(matched_product, case=False, na=False, regex=False)]
            rules_used.append(f"Product contains '{matched_product}'")
        if matched_region:
            sub = sub.loc[sub["Region"] == matched_region]
            rules_used.append(f"Region = {matched_region}")
        if matched_stockist:
            sub = sub.loc[sub["Stockist Name"] == matched_stockist]
            rules_used.append(f"Stockist = {matched_stockist}")
        if matched_period:
            sub = sub.loc[(sub["_quarter"] == matched_period) | (sub["_month"] == matched_period)]
            rules_used.append(f"Period = {matched_period}")

        cols = ["Bill No", "Date_Str", "Region", "Stockist Name", "SKU", "Batch No", "Qty", "Free Qty", "Purchase Rate", "_scheme_cost", "_excel_row"]
        rows = [[str(r["Bill No"]), str(r["Date_Str"]), str(r["Region"]), str(r["Stockist Name"]), str(r["SKU"]), str(r["Batch No"]), round(float(r["Qty"] or 0), 1), round(float(r["Free Qty"] or 0), 1), round(float(r["Purchase Rate"] or 0), 2), round(float(r["_scheme_cost"] or 0), 2), int(r["_excel_row"])] for r in sub[cols].head(100).to_dict("records")]
        n_bills = int(sub["Bill No"].nunique())
        tot_free = round(float(sub["Free Qty"].sum()), 1)
        tot_cost = round(float(sub["_scheme_cost"].sum()), 2)
        return _dumps_safe({
            "handled": True,
            "query": q_raw,
            "source": "Direct",
            "understoodAs": f"Free-only bills matching {matched_sku or matched_product or 'all SKUs'}" + (f" in {matched_region}" if matched_region else ""),
            "rulesUsed": rules_used,
            "clarifyingQuestion": None,
            "answerText": f"Found {n_bills} bill(s) ({len(sub)} line(s)) with only free units, totalling {tot_free:,.1f} free units (cost ₹{tot_cost:,.2f}).",
            "headers": ["Bill No", "Date", "Region", "Stockist", "SKU", "Batch", "Qty", "Free Qty", "Pur Rate", "Scheme Cost", "Excel Row"],
            "rows": rows,
            "totalRows": int(len(sub)),
            "othersSummary": None,
            "chartHint": {"type": "bar", "xCol": 3, "yCol": 7, "title": "Free Qty by Stockist"} if rows else None,
            "queryPlan": {"mode": "free_only", "product": matched_product, "sku": matched_sku, "region": matched_region, "stockist": matched_stockist, "period": matched_period},
            "tokensUsed": 0,
            "cached": False,
        })

    # Apply common filters for remaining rules
    sub = _active_sales_df(df_work)
    if matched_sku:
        sub = sub.loc[sub["SKU"] == matched_sku]
        rules_used.append(f"SKU = {matched_sku}")
    elif matched_product:
        sub = sub.loc[sub["Product"].str.contains(matched_product, case=False, na=False, regex=False)]
        rules_used.append(f"Product contains '{matched_product}'")
    if matched_region:
        sub = sub.loc[sub["Region"] == matched_region]
        rules_used.append(f"Region = {matched_region}")
    if matched_stockist:
        sub = sub.loc[sub["Stockist Name"] == matched_stockist]
        rules_used.append(f"Stockist = {matched_stockist}")
    if matched_period:
        sub = sub.loc[(sub["_quarter"] == matched_period) | (sub["_month"] == matched_period)]
        rules_used.append(f"Period = {matched_period}")

    # Pattern B: "products with high margin but low sales" (and/but/or/not qualifier queries)
    has_high_margin = ("high margin" in ql) or ("top margin" in ql)
    has_low_sales = ("low sales" in ql) or ("bottom sales" in ql) or ("slow" in ql)
    has_high_sales = ("high sales" in ql) or ("top sales" in ql) or ("best selling" in ql)
    has_low_margin = ("low margin" in ql) or ("negative margin" in ql) or ("loss" in ql)
    has_high_scheme = ("high scheme" in ql) or ("high free" in ql)

    if any([has_high_margin, has_low_sales, has_high_sales, has_low_margin, has_high_scheme]):
        subj_col = "Stockist Name" if "stockist" in ql else ("Region" if "region" in ql else "SKU")
        agg = sub.groupby(subj_col, sort=False).agg(
            sales=("Item Amount", "sum"),
            profit=("Profit", "sum"),
            qty=("Qty", "sum"),
            free=("Free Qty", "sum"),
            bills=("Bill No", "nunique"),
        ).reset_index()
        agg["margin_pct"] = np.where(agg["sales"] != 0, agg["profit"] / agg["sales"] * 100.0, 0.0)
        agg["scheme_pct"] = np.where(agg["qty"] > 0, agg["free"] / agg["qty"] * 100.0, 0.0)

        conds = []
        if has_high_margin:
            cut = float(agg["margin_pct"].quantile(high_q)) if len(agg) else 0
            conds.append(agg["margin_pct"] >= cut)
            rules_used.append(f"High margin >= {cut:.1f}% (top {100 - high_q*100:.0f}%)")
        if has_low_margin:
            if "loss" in ql or "negative" in ql:
                conds.append(agg["profit"] < 0)
                rules_used.append("Loss / negative profit < ₹0")
            else:
                cut = float(agg["margin_pct"].quantile(low_q)) if len(agg) else 0
                conds.append(agg["margin_pct"] <= cut)
                rules_used.append(f"Low margin <= {cut:.1f}% (bottom {low_q*100:.0f}%)")
        if has_low_sales:
            cut = float(agg["sales"].quantile(low_q)) if len(agg) else 0
            conds.append(agg["sales"] <= cut)
            rules_used.append(f"Low sales <= ₹{cut:,.0f} (bottom {low_q*100:.0f}%)")
        if has_high_sales:
            cut = float(agg["sales"].quantile(high_q)) if len(agg) else 0
            conds.append(agg["sales"] >= cut)
            rules_used.append(f"High sales >= ₹{cut:,.0f} (top {100 - high_q*100:.0f}%)")
        if has_high_scheme:
            cut = float(agg["scheme_pct"].quantile(high_q)) if len(agg) else 0
            conds.append(agg["scheme_pct"] >= cut)
            rules_used.append(f"High scheme >= {cut:.1f}% (top {100 - high_q*100:.0f}%)")

        if conds:
            use_or = " or " in ql and " and " not in ql and " but " not in ql
            m = conds[0]
            for c in conds[1:]:
                m = (m | c) if use_or else (m & c)
            res_df = agg.loc[m].sort_values("margin_pct" if has_high_margin else "sales", ascending=has_low_sales and not has_high_margin)
            rows = [[str(r[subj_col]), round(float(r["sales"]), 2), round(float(r["profit"]), 2), round(float(r["margin_pct"]), 1), round(float(r["qty"]), 1), round(float(r["free"]), 1), round(float(r["scheme_pct"]), 1), int(r["bills"])] for r in res_df.head(50).to_dict("records")]
            return _dumps_safe({
                "handled": True,
                "query": q_raw,
                "source": "Direct",
                "understoodAs": f"{subj_col} filtered by {'; '.join(rules_used)}",
                "rulesUsed": rules_used,
                "clarifyingQuestion": None,
                "answerText": f"Found {len(res_df)} {subj_col}(s) matching your criteria.",
                "headers": [subj_col, "Sales (₹)", "Profit (₹)", "Margin %", "Paid Qty", "Free Qty", "Scheme %", "Bills"],
                "rows": rows,
                "totalRows": int(len(res_df)),
                "othersSummary": None,
                "chartHint": {"type": "bar", "xCol": 0, "yCol": 3 if has_high_margin else 1, "title": f"{subj_col} Comparison"} if rows else None,
                "queryPlan": {"mode": "qualifier", "subject": subj_col, "region": matched_region, "period": matched_period, "product": matched_product, "sku": matched_sku},
                "tokensUsed": 0,
                "cached": False,
            })

    # Pattern C: Specific metric lookup (e.g. "qty of MUPSIN 5GM sold", "sales in Delhi", "top 10 products")
    if matched_sku or matched_product or matched_region or matched_stockist or any(w in ql for w in ["qty", "quantity", "sales", "profit", "margin", "top ", "bottom ", "bills", "batch"]):
        top_m = re.search(r"\b(top|bottom)\s+(\d{1,3})\b", ql)
        top_n = int(top_m.group(2)) if top_m else 20
        asc = bool(top_m and top_m.group(1) == "bottom")

        # Scalar answer if single entity requested without "top/bottom" or "by "
        if (matched_sku or matched_product or matched_stockist) and not top_m and " by " not in ql:
            tot_qty = round(float(sub["Qty"].sum()), 2)
            tot_free = round(float(sub["Free Qty"].sum()), 2)
            tot_sales = round(float(sub["Item Amount"].sum()), 2)
            tot_gp = round(float(sub["Profit"].sum()), 2)
            tot_m = round((tot_gp / tot_sales * 100.0) if tot_sales != 0 else 0.0, 2)
            n_bills = int(sub["Bill No"].nunique())
            n_st = int(sub["Stockist Name"].nunique())
            target_lbl = matched_sku or matched_product or matched_stockist
            if matched_region: target_lbl += f" in {matched_region}"
            if matched_period: target_lbl += f" ({matched_period})"
            by_reg = sub.groupby("Region").agg(qty=("Qty", "sum"), free=("Free Qty", "sum"), sales=("Item Amount", "sum"), profit=("Profit", "sum"), bills=("Bill No", "nunique")).reset_index().sort_values("qty" if "qty" in ql else "sales", ascending=False)
            rows = [[str(r["Region"]), round(float(r["qty"]), 1), round(float(r["free"]), 1), round(float(r["sales"]), 2), round(float(r["profit"]), 2), int(r["bills"])] for r in by_reg.head(20).to_dict("records")]
            return _dumps_safe({
                "handled": True,
                "query": q_raw,
                "source": "Direct",
                "understoodAs": f"Totals for {target_lbl}, broken down by Region",
                "rulesUsed": rules_used or ["Exact entity match"],
                "clarifyingQuestion": None,
                "answerText": f"{target_lbl}: {tot_qty:,.1f} paid units (+ {tot_free:,.1f} free), ₹{tot_sales:,.2f} sales ex-GST, ₹{tot_gp:,.2f} gross profit ({tot_m:.1f}% margin) across {n_bills} bill(s) and {n_st} stockist(s).",
                "headers": ["Region", "Paid Qty", "Free Qty", "Sales (₹)", "Profit (₹)", "Bills"],
                "rows": rows,
                "totalRows": int(len(by_reg)),
                "othersSummary": None,
                "chartHint": {"type": "bar", "xCol": 0, "yCol": 1 if "qty" in ql else 3, "title": f"{target_lbl} by Region"} if rows else None,
                "queryPlan": {"mode": "entity_summary", "product": matched_product, "sku": matched_sku, "region": matched_region, "stockist": matched_stockist, "period": matched_period},
                "tokensUsed": 0,
                "cached": False,
            })

        # Ranking breakdown
        gb = "Stockist Name" if "stockist" in ql else ("Region" if "region" in ql and not matched_region else ("Bill No" if "bill" in ql else ("Batch No" if "batch" in ql else "SKU")))
        sort_col = "profit" if "profit" in ql else ("qty" if ("qty" in ql or "quantity" in ql) else ("free" if "free" in ql else "sales"))
        g = sub.groupby(gb, sort=False).agg(sales=("Item Amount", "sum"), profit=("Profit", "sum"), qty=("Qty", "sum"), free=("Free Qty", "sum"), bills=("Bill No", "nunique")).reset_index()
        g["margin_pct"] = np.where(g["sales"] != 0, g["profit"] / g["sales"] * 100.0, 0.0)
        g = g.sort_values(sort_col, ascending=asc)
        rows = [[str(r[gb]), round(float(r["sales"]), 2), round(float(r["profit"]), 2), round(float(r["margin_pct"]), 1), round(float(r["qty"]), 1), round(float(r["free"]), 1), int(r["bills"])] for r in g.head(top_n).to_dict("records")]
        return _dumps_safe({
            "handled": True,
            "query": q_raw,
            "source": "Direct",
            "understoodAs": f"{'Bottom' if asc else 'Top'} {top_n} {gb} by {sort_col}" + (f" in {matched_region}" if matched_region else ""),
            "rulesUsed": rules_used + [f"Grouped by {gb}, sorted by {sort_col} {'ASC' if asc else 'DESC'}"],
            "clarifyingQuestion": None,
            "answerText": f"Showing {min(top_n, len(g))} of {len(g)} {gb}(s) ranked by {sort_col}.",
            "headers": [gb, "Sales (₹)", "Profit (₹)", "Margin %", "Paid Qty", "Free Qty", "Bills"],
            "rows": rows,
            "totalRows": int(len(g)),
            "othersSummary": None,
            "chartHint": {"type": "bar", "xCol": 0, "yCol": 2 if sort_col == "profit" else (4 if sort_col == "qty" else 1), "title": f"{gb} by {sort_col}"} if rows else None,
            "queryPlan": {"mode": "ranking", "groupBy": gb, "sortBy": sort_col, "region": matched_region, "period": matched_period, "topN": top_n},
            "tokensUsed": 0,
            "cached": False,
        })

    # Instant fuzzy match across all key text columns (bill, batch, code, product, stockist)
    if len(q_raw) >= 2:
        mask = (
            df_all["Product"].str.contains(q_raw, case=False, na=False, regex=False) |
            df_all["Stockist Name"].str.contains(q_raw, case=False, na=False, regex=False) |
            df_all["Stockist Code"].str.contains(q_raw, case=False, na=False, regex=False) |
            df_all["Bill No"].str.contains(q_raw, case=False, na=False, regex=False) |
            df_all["Batch No"].str.contains(q_raw, case=False, na=False, regex=False) |
            df_all["Region"].str.contains(q_raw, case=False, na=False, regex=False)
        )
        hits = df_all.loc[mask]
        if len(hits) > 0:
            cols = ["_excel_row", "Date_Str", "Region", "Stockist Name", "Bill No", "SKU", "Batch No", "Qty", "Free Qty", "Item Amount", "Profit"]
            rows = [[int(r["_excel_row"]), str(r["Date_Str"]), str(r["Region"]), str(r["Stockist Name"]), str(r["Bill No"]), str(r["SKU"]), str(r["Batch No"]), round(float(r["Qty"] or 0), 1), round(float(r["Free Qty"] or 0), 1), round(float(r["Item Amount"] or 0), 2), round(float(r["Profit"] or 0), 2)] for r in hits[cols].head(50).to_dict("records")]
            return _dumps_safe({
                "handled": True,
                "query": q_raw,
                "source": "Direct",
                "understoodAs": f"Exact index match for '{q_raw}' across all cleaned columns",
                "rulesUsed": ["Substring match on Product, Stockist, Code, Bill No, Batch No, Region"],
                "clarifyingQuestion": None,
                "answerText": f"Found {len(hits)} row(s) matching '{q_raw}'.",
                "headers": ["Excel Row", "Date", "Region", "Stockist", "Bill No", "SKU", "Batch", "Qty", "Free Qty", "Sales (₹)", "Profit (₹)"],
                "rows": rows,
                "totalRows": int(len(hits)),
                "othersSummary": None,
                "chartHint": None,
                "queryPlan": {"mode": "text_search", "term": q_raw},
                "tokensUsed": 0,
                "cached": False,
            })

    return _dumps_safe({"handled": False, "reason": "No direct Python pattern or exact entity matched."})


def run_query_builder(plan_json):
    plan = json.loads(plan_json)
    df_all = STATE["df_clean"]
    if df_all is None:
        return _dumps_safe({"error": "No data loaded."})
    sub = _apply_filter_tree(df_all, plan.get("filters"))
    gb = plan.get("groupBy")
    lim = min(max(int(plan.get("limit", 50)), 1), 500)
    if gb and gb in sub.columns:
        g = sub.groupby(gb, sort=False).agg(
            sales=("Item Amount", "sum"),
            gross_profit=("Profit", "sum"),
            qty=("Qty", "sum"),
            free_qty=("Free Qty", "sum"),
            bills=("Bill No", "nunique"),
            lines=("Bill No", "count"),
        ).reset_index()
        g["margin_pct"] = np.where(g["sales"] != 0, g["gross_profit"] / g["sales"] * 100.0, 0.0)
        sc = plan.get("sortBy", "sales")
        if sc in g.columns:
            g = g.sort_values(sc, ascending=(plan.get("sortDir", "desc") == "asc"))
        rows = [[str(r[gb]), round(float(r["sales"]), 2), round(float(r["gross_profit"]), 2), round(float(r["margin_pct"]), 1), round(float(r["qty"]), 1), round(float(r["free_qty"]), 1), int(r["bills"]), int(r["lines"])] for r in g.head(lim).to_dict("records")]
        return _dumps_safe({
            "headers": [gb, "Sales (₹)", "Profit (₹)", "Margin %", "Paid Qty", "Free Qty", "Bills", "Lines"],
            "rows": rows,
            "totalRows": int(len(g)),
        })
    cols = ["_excel_row", "Date_Str", "Region", "Stockist Name", "Bill No", "SKU", "Batch No", "Line Type", "Qty", "Free Qty", "PTS", "Item Amount", "Profit"]
    rows = [[int(r["_excel_row"]), str(r["Date_Str"]), str(r["Region"]), str(r["Stockist Name"]), str(r["Bill No"]), str(r["SKU"]), str(r["Batch No"]), str(r["Line Type"]), round(float(r["Qty"] or 0), 1), round(float(r["Free Qty"] or 0), 1), round(float(r["PTS"] or 0), 2), round(float(r["Item Amount"] or 0), 2), round(float(r["Profit"] or 0), 2)] for r in sub[cols].head(lim).to_dict("records")]
    return _dumps_safe({
        "headers": ["Excel Row", "Date", "Region", "Stockist", "Bill No", "SKU", "Batch", "Line Type", "Qty", "Free Qty", "PTS", "Sales (₹)", "Profit (₹)"],
        "rows": rows,
        "totalRows": int(len(sub)),
    })


def build_strategy_context(payload_json):
    payload = json.loads(payload_json)
    df_all = STATE["df_clean"]
    cleaning = STATE["cleaning"]
    if df_all is None:
        return _dumps_safe({"error": "No data loaded."})
    df_sales = _active_sales_df(df_all)
    b = STATE.get("last_bundle") or {}

    issue_id = payload.get("issueId")
    ws_id = payload.get("whiteSpaceId")
    question = str(payload.get("question", ""))
    scope_type = payload.get("scopeType", "company")
    scope_value = str(payload.get("scopeValue", ""))

    ctx = {
        "dataSummary": {
            "fy": cleaning["fyLabel"],
            "dateRange": [cleaning["dateMin"], cleaning["dateMax"]],
            "mtdMonth": cleaning["mtdMonth"],
            "kpis": {k: b.get("kpis", {}).get(k) for k in ("netSales", "grossProfit", "marginPct", "paidQty", "freeQty", "schemeRatioPct", "activeStockists", "activeSkus")},
        },
        "objective": payload.get("objective", "gross_profit"),
        "minMarginPct": payload.get("minMarginPct", 0),
        "timeFrame": payload.get("timeFrame", "Next 60 days"),
        "question": question,
    }

    target_sku = None
    target_reg = None

    if issue_id and issue_id in STATE["issues_cache"]:
        it = STATE["issues_cache"][issue_id]
        ctx["issue"] = it
        target_sku = it.get("sku")
        target_reg = it.get("region")
    elif ws_id:
        ws = next((w for w in STATE.get("whitespace_cache", []) if w["id"] == ws_id), None)
        if ws:
            ctx["whiteSpace"] = ws
            target_sku = ws["sku"]
            target_reg = ws["region"]
    else:
        if scope_type == "product" and scope_value:
            target_sku = scope_value
        elif scope_type == "region" and scope_value:
            target_reg = scope_value
        else:
            # Infer from question text
            ql = question.lower()
            for r in df_sales["Region"].unique().tolist():
                if r and r.lower() in ql:
                    target_reg = r
                    break
            for p in sorted(df_sales["Product"].unique().tolist(), key=len, reverse=True):
                if p and (p.lower() in ql or (len(p.split()[0]) >= 4 and p.split()[0].lower() in ql)):
                    target_sku = df_sales.loc[df_sales["Product"] == p, "SKU"].iloc[0]
                    break

    if target_sku:
        ctx["targetSkuProfile"] = json.loads(get_entity_360("product", target_sku))
        # Trim large arrays for token discipline
        p360 = ctx["targetSkuProfile"]
        if isinstance(p360, dict):
            p360["stockistMix"] = (p360.get("stockistMix") or [])[:12]
            p360["issues"] = [{"id": i["id"], "title": i["title"], "inrAtStake": i["inrAtStake"]} for i in (p360.get("issues") or [])[:5]]
            p360["whiteSpace"] = [{"id": w["id"], "region": w["region"], "missingCount": len(w["missingStockists"]), "potentialProfit": w["potentialProfit"]} for w in (p360.get("whiteSpace") or [])[:5]]
            # Non-buyers sample
            buyers = set(df_sales.loc[df_sales["SKU"] == target_sku, "Stockist Name"].unique().tolist())
            pool = df_sales.loc[df_sales["Region"] == target_reg] if target_reg else df_sales
            non_buyers = sorted(list(set(pool["Stockist Name"].unique().tolist()) - buyers))[:15]
            ctx["nonBuyingStockists"] = non_buyers
            ctx["boughtTogether"] = [p for p in b.get("boughtTogether", []) if p["skuA"] == target_sku or p["skuB"] == target_sku][:5]

    if target_reg:
        r360 = json.loads(get_entity_360("region", target_reg))
        if isinstance(r360, dict):
            r360["skuMix"] = (r360.get("skuMix") or [])[:12]
            r360["stockistMix"] = (r360.get("stockistMix") or [])[:12]
            r360["issues"] = [{"id": i["id"], "title": i["title"], "inrAtStake": i["inrAtStake"]} for i in (r360.get("issues") or [])[:5]]
            ctx["targetRegionProfile"] = r360

    # Peer comparison summary
    ctx["regionPeers"] = [
        {"region": r["region"], "sales": r["sales"], "marginPct": r["marginPct"], "schemeRatioPct": r["schemeRatioPct"]}
        for r in b.get("regions", [])[:8]
    ]

    # Compute baseline snapshot for Strategy Tracker
    scope_df = df_sales
    if target_reg: scope_df = scope_df.loc[scope_df["Region"] == target_reg]
    if target_sku: scope_df = scope_df.loc[scope_df["SKU"] == target_sku]
    s_tot = float(scope_df["Item Amount"].sum())
    gp_tot = float(scope_df["Profit"].sum())
    ctx["baseline"] = {
        "sales": round(s_tot, 2),
        "grossProfit": round(gp_tot, 2),
        "marginPct": round((gp_tot / s_tot * 100.0) if s_tot != 0 else 0.0, 2),
        "qty": round(float(scope_df["Qty"].sum()), 2),
        "stockists": int(scope_df["Stockist Name"].nunique()),
        "month": cleaning["dateMax"][:7],
    }

    return _dumps_safe(ctx)


def get_advanced_visuals():
    """Return compact aggregates for Sankey, Region x Month 3D/race bar, and Product->Pack sunburst."""
    df_all = STATE["df_clean"]
    if df_all is None:
        return _dumps_safe({"error": "No report loaded."})
    df_sales = _active_sales_df(df_all)
    if len(df_sales) == 0:
        return _dumps_safe({"sankey": {"nodes": [], "links": []}, "regionMonth": {"months": [], "regions": [], "rows": []}, "sunburst": []})

    # 1. Sankey: top Regions -> top Stockists -> top Products
    top_regs = df_sales.groupby("Region")["Item Amount"].sum().sort_values(ascending=False).head(6).index.tolist()
    sub_s = df_sales.loc[df_sales["Region"].isin(top_regs)]
    top_stks = sub_s.groupby("Stockist Name")["Item Amount"].sum().sort_values(ascending=False).head(12).index.tolist()
    sub_s = sub_s.loc[sub_s["Stockist Name"].isin(top_stks)]
    top_prods = sub_s.groupby("Product")["Item Amount"].sum().sort_values(ascending=False).head(12).index.tolist()
    sub_s = sub_s.loc[sub_s["Product"].isin(top_prods)]

    nodes = []
    seen_nodes = set()
    def _push_node(name, depth):
        if name not in seen_nodes:
            seen_nodes.add(name)
            nodes.append({"name": name, "depth": depth})

    links = []
    rs = sub_s.groupby(["Region", "Stockist Name"])["Item Amount"].sum().reset_index()
    for rec in rs.to_dict("records"):
        v = _safe_float(rec["Item Amount"], 0.0)
        if v <= 0:
            continue
        r_lbl = f"R: {rec['Region']}"
        s_lbl = f"S: {rec['Stockist Name']}"
        _push_node(r_lbl, 0)
        _push_node(s_lbl, 1)
        links.append({"source": r_lbl, "target": s_lbl, "value": round(v, 2)})

    sp = sub_s.groupby(["Stockist Name", "Product"])["Item Amount"].sum().reset_index()
    for rec in sp.to_dict("records"):
        v = _safe_float(rec["Item Amount"], 0.0)
        if v <= 0:
            continue
        s_lbl = f"S: {rec['Stockist Name']}"
        p_lbl = f"P: {rec['Product']}"
        _push_node(s_lbl, 1)
        _push_node(p_lbl, 2)
        links.append({"source": s_lbl, "target": p_lbl, "value": round(v, 2)})

    # 2. Region x Month series (for 3D bars, 2D heatmap, Map time slider, Bar Race)
    months = sorted(df_sales["_month"].dropna().unique().tolist())
    all_regs = df_sales.groupby("Region")["Item Amount"].sum().sort_values(ascending=False).head(25).index.tolist()
    rm = df_sales.loc[df_sales["Region"].isin(all_regs)].groupby(["Region", "_month"]).agg(
        sales=("Item Amount", "sum"),
        profit=("Profit", "sum"),
        qty=("Qty", "sum"),
        free=("Free Qty", "sum"),
    ).reset_index()
    rm_rows = []
    m_idx = {m: i for i, m in enumerate(months)}
    r_idx = {r: i for i, r in enumerate(all_regs)}
    for rec in rm.to_dict("records"):
        s = _safe_float(rec["sales"], 0.0)
        p = _safe_float(rec["profit"], 0.0)
        mp = round((p / s * 100.0) if s != 0 else 0.0, 1)
        rm_rows.append({
            "regionIdx": r_idx[rec["Region"]],
            "monthIdx": m_idx[rec["_month"]],
            "region": rec["Region"],
            "month": rec["_month"],
            "sales": round(s, 2),
            "profit": round(p, 2),
            "marginPct": mp,
            "qty": round(_safe_float(rec["qty"], 0.0), 1),
            "freeQty": round(_safe_float(rec["free"], 0.0), 1),
        })

    # 3. Product -> Pack Sunburst & Treemap tree (top 20 products)
    top_p_all = df_sales.groupby("Product")["Item Amount"].sum().sort_values(ascending=False).head(20).index.tolist()
    pp = df_sales.loc[df_sales["Product"].isin(top_p_all)].groupby(["Product", "Pack"]).agg(
        sales=("Item Amount", "sum"),
        profit=("Profit", "sum"),
    ).reset_index()
    sun_map = {}
    for rec in pp.to_dict("records"):
        prod = str(rec["Product"] or "Other")
        pack = str(rec["Pack"] or "Standard")
        s = _safe_float(rec["sales"], 0.0)
        p = _safe_float(rec["profit"], 0.0)
        if s <= 0:
            continue
        sun_map.setdefault(prod, []).append({
            "name": pack,
            "value": round(s, 2),
            "profit": round(p, 2),
            "marginPct": round((p / s * 100.0) if s > 0 else 0.0, 1),
        })
    sunburst = []
    for prod, kids in sun_map.items():
        tot_s = sum(k["value"] for k in kids)
        tot_p = sum(k["profit"] for k in kids)
        sunburst.append({
            "name": prod,
            "value": round(tot_s, 2),
            "profit": round(tot_p, 2),
            "marginPct": round((tot_p / tot_s * 100.0) if tot_s > 0 else 0.0, 1),
            "children": kids,
        })
    sunburst.sort(key=lambda x: x["value"], reverse=True)

    # 4. Stockist top SKUs lookup (for quick detail drawer)
    st_top = df_sales.groupby(["Stockist Name", "SKU"]).agg(
        sales=("Item Amount", "sum"),
        profit=("Profit", "sum"),
        qty=("Qty", "sum"),
        freeQty=("Free Qty", "sum"),
    ).reset_index().sort_values(["Stockist Name", "sales"], ascending=[True, False])
    st_map = {}
    for st_name, grp in st_top.groupby("Stockist Name", sort=False):
        st_map[st_name] = [
            {
                "sku": r["SKU"],
                "sales": round(_safe_float(r["sales"], 0.0), 2),
                "profit": round(_safe_float(r["profit"], 0.0), 2),
                "qty": round(_safe_float(r["qty"], 0.0), 1),
                "freeQty": round(_safe_float(r["freeQty"], 0.0), 1),
            }
            for r in grp.head(8).to_dict("records")
        ]

    return _dumps_safe({
        "sankey": {"nodes": nodes, "links": links},
        "regionMonth": {"months": months, "monthLabels": [_month_label(m) for m in months], "regions": all_regs, "rows": rm_rows},
        "sunburst": sunburst,
        "stockistTopSkus": st_map,
    })


def get_management_report(tracker_json="{}", target_inr=0):
    """Build the 13-section management report purely from cleaned sales data and saved strategies."""
    df_all = STATE["df_clean"]
    cleaning = STATE["cleaning"]
    b = STATE.get("last_bundle")
    if df_all is None or not b:
        return _dumps_safe({"error": "No report loaded yet."})

    try:
        tracker = json.loads(tracker_json) if tracker_json else {}
    except Exception:
        tracker = {}
    strategies = tracker.get("strategies") or []
    df_sales = _active_sales_df(df_all)
    k = b["kpis"]
    monthly = b.get("monthly") or []
    regions = b.get("regions") or []
    products = b.get("products") or []
    stockists = b.get("stockists") or []
    issues = b.get("issues") or []
    ws_raw = b.get("whiteSpace")
    ws = ws_raw.get("opportunities", []) if isinstance(ws_raw, dict) else (ws_raw or [])
    disc = b.get("discrepancies") or {}
    forecast = b.get("forecast") or {}

    def _inr_txt(v):
        av = abs(float(v or 0.0))
        sign = "-" if float(v or 0.0) < 0 else ""
        if av >= 1e7:
            return f"{sign}₹{av / 1e7:.2f} Cr"
        if av >= 1e5:
            return f"{sign}₹{av / 1e5:.2f} L"
        return f"{sign}₹{av:,.0f}"

    # 1. Cover
    dq_flags = int(cleaning.get("formulaMismatchCount", 0)) + int(disc.get("totalEntries", 0))
    dq_status = "Clean — no flagged items" if dq_flags == 0 else f"Attention — {dq_flags} flagged check item(s) noted in Appendix"
    cover = {
        "title": "Monthly Performance & Action Review",
        "company": "Antila Lifescience",
        "period": f"{cleaning.get('fyLabel', '')} ({cleaning.get('dateMin', '')} to {cleaning.get('dateMax', '')})",
        "dataDate": cleaning.get("todayDate", ""),
        "dataQualityStatus": dq_status,
        "takeaway": f"Review covering {cleaning.get('dateMin', '')} through {cleaning.get('dateMax', '')} with {dq_status.lower()}.",
    }

    # 2. One-page summary (5 KPIs, 3 wins, 3 concerns, decisions needed)
    top_reg = regions[0] if regions else None
    top_sku = products[0] if products else None
    high_issues = [i for i in issues if i.get("severity") == "High"]
    wins = []
    if top_reg:
        wins.append(f"{top_reg['region']} led territory revenue at {_inr_txt(top_reg['sales'])} with {top_reg['marginPct']:.1f}% margin.")
    if top_sku:
        wins.append(f"{top_sku['sku']} contributed {_inr_txt(top_sku['sales'])} ({top_sku['contributionPct']:.1f}% of net sales).")
    growing = [r for r in regions if (r.get("growthPct") or 0) > 10]
    if growing:
        g0 = sorted(growing, key=lambda x: x["growthPct"], reverse=True)[0]
        wins.append(f"{g0['region']} daily sales pace rose {g0['growthPct']:+.1f}% versus the prior month.")
    elif k.get("repeatRatePct", 0) > 0:
        wins.append(f"Buyer repeat rate reached {k['repeatRatePct']:.1f}% across {k['activeStockists']} active stockists.")

    concerns = []
    if high_issues:
        concerns.append(f"{len(high_issues)} high-priority issue(s) account for {_inr_txt(sum(i.get('inrAtStake', 0) for i in high_issues[:5]))} at stake across top 5 items.")
    if k.get("schemeRatioPct", 0) > 12:
        concerns.append(f"Scheme intensity is {k['schemeRatioPct']:.1f}% ({_inr_txt(k['schemeCost'])} free goods cost), pressing on gross margin.")
    lapsed = [s for s in stockists if s.get("segment") in ("At Risk", "Hibernating", "Lapsed")]
    if lapsed:
        concerns.append(f"{len(lapsed)} stockist account(s) are overdue or lapsed and need immediate follow-up.")
    if not concerns:
        concerns.append("No major red flags triggered under current review thresholds.")

    decisions = []
    if high_issues:
        decisions.append(f"Approve immediate review of top issue: {high_issues[0]['title']}.")
    if ws:
        decisions.append(f"Confirm field coverage plan for top {min(3, len(ws))} white space gap(s) worth {_inr_txt(sum(w.get('potentialProfit', 0) for w in ws[:3]))} potential profit.")
    if k.get("schemeCost", 0) > 0:
        decisions.append("Set clear scheme approval limits where free-goods ratio exceeds target margin.")
    if not decisions:
        decisions.append("Confirm monthly growth targets for next quarter.")

    summary_kpis = [
        {"label": "Net Sales (ex-GST)", "value": _inr_txt(k["netSales"]), "change": f"{k['deltas'].get('netSales', 0):+.1f}%" if k["deltas"].get("netSales") is not None else "—"},
        {"label": "Gross Profit", "value": _inr_txt(k["grossProfit"]), "change": f"{k['deltas'].get('grossProfit', 0):+.1f}%" if k["deltas"].get("grossProfit") is not None else "—"},
        {"label": "Margin %", "value": f"{k['marginPct']:.1f}%", "change": f"{k['deltas'].get('marginPct', 0):+.1f} pts" if k["deltas"].get("marginPct") is not None else "—"},
        {"label": "Scheme Cost", "value": _inr_txt(k["schemeCost"]), "change": f"{k['schemeRatioPct']:.1f}% ratio"},
        {"label": "Active Stockists", "value": str(k["activeStockists"]), "change": f"{k['newStockists']} new"},
    ]
    summary = {
        "takeaway": f"Net sales stood at {_inr_txt(k['netSales'])} with {_inr_txt(k['grossProfit'])} gross profit ({k['marginPct']:.1f}% margin).",
        "kpis": summary_kpis,
        "wins": wins[:3],
        "concerns": concerns[:3],
        "decisions": decisions[:3],
    }

    # 3. Scorecard (Month, Quarter, YTD)
    tgt = float(target_inr or 0)
    curr_m = monthly[-1] if monthly else None
    prev_m = monthly[-2] if len(monthly) >= 2 else None
    quarters = b.get("quarterly") or []
    curr_q = quarters[-1] if quarters else None
    prev_q = quarters[-2] if len(quarters) >= 2 else None

    def _sc_row(label, sales_now, sales_prev, margin_now, profit_now, target_val=None):
        chg = f"{((sales_now - sales_prev) / abs(sales_prev) * 100.0):+.1f}%" if (sales_prev and sales_prev > 0) else "Not enough data"
        tgt_txt = f"{sales_now / target_val * 100.0:.1f}% of {_inr_txt(target_val)}" if (target_val and target_val > 0) else "No target set"
        return [label, _inr_txt(sales_now), _inr_txt(profit_now), f"{margin_now:.1f}%", chg, tgt_txt]

    sc_rows = []
    if curr_m:
        m_now_s = curr_m["dailySales"] * curr_m["days"] if curr_m else 0
        m_prev_s = (prev_m["dailySales"] * curr_m["days"]) if (prev_m and curr_m) else 0
        sc_rows.append(_sc_row(f"Latest Month ({curr_m['label']})", m_now_s, m_prev_s if prev_m else 0, curr_m["marginPct"], curr_m["grossProfit"], (tgt / 12.0) if tgt > 0 else None))
    if curr_q:
        sc_rows.append(_sc_row(f"Latest Quarter ({curr_q['label']})", curr_q["sales"], prev_q["sales"] if prev_q else 0, curr_q["marginPct"], curr_q["grossProfit"], (tgt / 4.0) if tgt > 0 else None))
    sc_rows.append(_sc_row(f"Year to Date ({cleaning.get('fyLabel', '')})", k["netSales"], 0, k["marginPct"], k["grossProfit"], tgt if tgt > 0 else None))

    scorecard = {
        "takeaway": f"YTD revenue reached {_inr_txt(k['netSales'])}" + (f" ({k['netSales'] / tgt * 100:.1f}% of full-year target)." if tgt > 0 else "; enter a full-year target in Overview to track achievement."),
        "headers": ["Horizon", "Net Sales", "Gross Profit", "Margin %", "vs Prior Period (pace)", "vs Target"],
        "rows": sc_rows,
    }

    # 4. Why sales and profit changed (volume, rate, mix, scheme, cost bridge)
    bridge_rows = []
    bridge_chart = []
    if len(monthly) >= 2:
        mp, mc = monthly[-2], monthly[-1]
        d_prev = df_sales.loc[df_sales["_month"] == mp["month"]]
        d_curr = df_sales.loc[df_sales["_month"] == mc["month"]]
        sp_day = float(d_prev["Item Amount"].sum()) / max(mp["days"], 1)
        sc_day = float(d_curr["Item Amount"].sum()) / max(mc["days"], 1)
        pp_day = float(d_prev["Profit"].sum()) / max(mp["days"], 1)
        pc_day = float(d_curr["Profit"].sum()) / max(mc["days"], 1)
        scale = max(mc["days"], 1)

        prev_sales_eq = sp_day * scale
        curr_sales_eq = sc_day * scale
        prev_prof_eq = pp_day * scale
        curr_prof_eq = pc_day * scale
        diff_prof = curr_prof_eq - prev_prof_eq

        p_qty = float(d_prev["Qty"].sum()) / max(mp["days"], 1) * scale
        c_qty = float(d_curr["Qty"].sum()) / max(mc["days"], 1) * scale
        p_rate = float(d_prev["Item Amount"].sum()) / max(float(d_prev["Qty"].sum()), 1.0)
        c_rate = float(d_curr["Item Amount"].sum()) / max(float(d_curr["Qty"].sum()), 1.0)
        p_margin = (pp_day / sp_day) if sp_day > 0 else 0.0
        vol_effect = (c_qty - p_qty) * p_rate * p_margin
        rate_effect = (c_rate - p_rate) * c_qty * p_margin

        p_sch = float(d_prev["_scheme_cost"].sum()) / max(mp["days"], 1) * scale
        c_sch = float(d_curr["_scheme_cost"].sum()) / max(mc["days"], 1) * scale
        scheme_effect = -(c_sch - p_sch)

        p_unit_cost = (float(d_prev["COGS"].sum()) - float(d_prev["_scheme_cost"].sum())) / max(float(d_prev["Qty"].sum()), 1.0)
        c_unit_cost = (float(d_curr["COGS"].sum()) - float(d_curr["_scheme_cost"].sum())) / max(float(d_curr["Qty"].sum()), 1.0)
        cost_effect = -(c_unit_cost - p_unit_cost) * c_qty
        mix_effect = diff_prof - (vol_effect + rate_effect + scheme_effect + cost_effect)

        bridge_rows = [
            ["Prior Period Profit (pace-matched)", _inr_txt(prev_prof_eq), "Baseline"],
            ["Volume change", _inr_txt(vol_effect), "Paid units sold"],
            ["Selling price / rate change", _inr_txt(rate_effect), "Average PTS movement"],
            ["Product mix shift", _inr_txt(mix_effect), "Shift toward higher/lower margin packs"],
            ["Scheme cost impact", _inr_txt(scheme_effect), "Free goods cost change"],
            ["Unit cost impact", _inr_txt(cost_effect), "Purchase rate movement"],
            ["Current Period Profit", _inr_txt(curr_prof_eq), "Result"],
        ]
        bridge_chart = [
            {"name": "Prior Profit", "value": round(prev_prof_eq, 2)},
            {"name": "Volume", "value": round(vol_effect, 2)},
            {"name": "Price/Rate", "value": round(rate_effect, 2)},
            {"name": "Mix", "value": round(mix_effect, 2)},
            {"name": "Scheme", "value": round(scheme_effect, 2)},
            {"name": "Cost", "value": round(cost_effect, 2)},
            {"name": "Current Profit", "value": round(curr_prof_eq, 2)},
        ]
        bridge_take = f"Profit changed by {_inr_txt(diff_prof)} on a per-day basis from {mp['label']} to {mc['label']}."
    else:
        bridge_take = "Not enough data — need at least 2 months to compare sales and profit drivers."

    bridge = {
        "takeaway": bridge_take,
        "headers": ["Driver", "Estimated Profit Impact", "Plain Meaning"],
        "rows": bridge_rows,
        "chart": bridge_chart,
    }

    # 5. Product review: grow, protect, fix, review
    grow_g, protect_g, fix_g, review_g = [], [], [], []
    for p in products:
        q = p.get("quadrant", "")
        if "Star" in q or (p.get("growthPct") or 0) >= 5 and p["marginPct"] >= 35:
            grow_g.append(p)
        elif "Cash Cow" in q or (p["abcClass"] == "A" and p["marginPct"] >= 30):
            protect_g.append(p)
        elif p["marginPct"] < 20 or "Turnaround" in q:
            fix_g.append(p)
        else:
            review_g.append(p)
    prod_rows = []
    for grp_name, lst in [("Grow", grow_g), ("Protect", protect_g), ("Fix", fix_g), ("Review", review_g)]:
        for p in lst[:6]:
            prod_rows.append([grp_name, p["sku"], p["abcClass"] + p["xyzClass"], _inr_txt(p["sales"]), f"{p['marginPct']:.1f}%", f"{p['schemeRatioPct']:.1f}%"])
    product_review = {
        "takeaway": f"Portfolio splits into {len(grow_g)} Grow, {len(protect_g)} Protect, {len(fix_g)} Fix, and {len(review_g)} Review products.",
        "headers": ["Group", "Product & Pack", "Class", "Net Sales", "Margin %", "Scheme %"],
        "rows": prod_rows,
        "counts": {"Grow": len(grow_g), "Protect": len(protect_g), "Fix": len(fix_g), "Review": len(review_g)},
    }

    # 6. Region and stockist review
    top_conc = sum(s["contributionPct"] for s in stockists[:5]) if stockists else 0.0
    reg_rows = [[r["region"], _inr_txt(r["sales"]), f"{r['marginPct']:.1f}%", f"{r['schemeRatioPct']:.1f}%", str(r["stockists"]), f"{r['growthPct']:+.1f}%" if r.get("growthPct") is not None else "—"] for r in regions[:12]]
    stk_lapsed = [s for s in stockists if s.get("segment") in ("At Risk", "Hibernating", "Lapsed")]
    region_review = {
        "takeaway": f"Top 5 stockists account for {top_conc:.1f}% of sales; {len(stk_lapsed)} buyer(s) need reactivation and {k['newStockists']} joined this month.",
        "headers": ["Region", "Net Sales", "Margin %", "Scheme %", "Active Stockists", "Growth %"],
        "rows": reg_rows,
        "lapsedCount": len(stk_lapsed),
        "newCount": k["newStockists"],
        "top5ConcentrationPct": round(top_conc, 1),
    }

    # 7. Scheme review
    high_sch_prods = sorted([p for p in products if p["schemeCost"] > 0], key=lambda x: x["schemeCost"], reverse=True)[:10]
    sch_rows = [[p["sku"], f"{p['qty']:,.0f}", f"{p['freeQty']:,.0f}", f"{p['schemeRatioPct']:.1f}%", _inr_txt(p["schemeCost"]), f"{p['marginPct']:.1f}%"] for p in high_sch_prods]
    scheme_review = {
        "takeaway": f"Free goods cost {_inr_txt(k['schemeCost'])} ({k['schemeRatioPct']:.1f}% of paid units), directly lowering net realisation.",
        "headers": ["Product & Pack", "Paid Qty", "Free Qty", "Scheme %", "Scheme Cost", "Margin %"],
        "rows": sch_rows,
    }

    # 8. Priority issues ranked by INR at stake
    top_issues = sorted(issues, key=lambda x: x.get("inrAtStake", 0), reverse=True)[:15]
    iss_rows = [[i["id"], i["severity"], i["category"], i["title"], _inr_txt(i.get("inrAtStake", 0))] for i in top_issues]
    priority_issues = {
        "takeaway": f"{len(issues)} open issues detected; top 5 represent {_inr_txt(sum(i.get('inrAtStake', 0) for i in top_issues[:5]))} at stake.",
        "headers": ["ID", "Severity", "Category", "Issue", "Value at Stake"],
        "rows": iss_rows,
    }

    # 9. White space opportunities
    top_ws = sorted(ws, key=lambda x: x.get("potentialProfit", 0), reverse=True)[:12]
    ws_rows = [[w["region"], w["sku"], str(len(w.get("missingStockists", []))), _inr_txt(w.get("potentialValue", 0)), _inr_txt(w.get("potentialProfit", 0))] for w in top_ws]
    white_space_sec = {
        "takeaway": f"{len(ws)} uncovered opportunities could add up to {_inr_txt(sum(w.get('potentialProfit', 0) for w in ws))} in estimated gross profit.",
        "headers": ["Region", "Product & Pack", "Missing Stockists", "Est. Sales Potential", "Est. Profit Potential"],
        "rows": ws_rows,
    }

    # 10. Action plan (reusing saved strategies first, then top issues)
    act_rows = []
    for st in strategies[:10]:
        for ap in (st.get("actionPlan") or [])[:2]:
            act_rows.append([
                ap.get("what_to_say") or st.get("headline", "")[:80],
                ap.get("owner", "Sales"),
                ap.get("stockist", st.get("scopeValue", "—")),
                ap.get("sku", st.get("scopeValue", "—")),
                ap.get("deadline", "—"),
                st.get("kpiTarget", "—")[:45],
                _inr_txt(st.get("expectedImpact", 0)) if st.get("expectedImpact") else "See plan",
            ])
    if not act_rows:
        for i in top_issues[:6]:
            act_rows.append([
                f"Review & address {i['category'].lower()}",
                "Sales / PMT",
                i.get("stockist") or i.get("region") or "All accounts",
                i.get("sku") or "Key packs",
                "Next 30 days",
                f"Recover value at stake",
                _inr_txt(i.get("inrAtStake", 0)),
            ])
    action_plan = {
        "takeaway": f"{len(act_rows)} concrete action item(s) prioritised" + (" from saved strategies." if strategies else " from top detected issues."),
        "headers": ["Action", "Owner", "Stockist / Region", "Product", "Deadline", "Success Measure", "Expected Value"],
        "rows": act_rows,
    }

    # 11. Last period's actions
    last_rows = []
    achieved = behind = failed = early = 0
    for st in strategies:
        stat = str(st.get("status", "Too early"))
        if stat == "Achieved": achieved += 1
        elif stat == "Behind": behind += 1
        elif stat == "Failed": failed += 1
        else: early += 1
        nxt = "Scale to peer regions" if stat == "Achieved" else ("Review offer & field pitch" if stat in ("Behind", "Failed") else "Continue tracking weekly")
        last_rows.append([st.get("title", st.get("headline", ""))[:65], stat, st.get("savedDate", st.get("createdAt", "")[:10]), nxt])
    last_actions = {
        "takeaway": f"Saved plans status: {achieved} Achieved, {behind} Behind, {failed} Failed, {early} In progress / Too early." if strategies else "No prior saved strategies found yet — load your Tracker file to monitor follow-through.",
        "headers": ["Saved Strategy", "Status", "Saved Date", "Next Step"],
        "rows": last_rows,
    }

    # 12. Forecast and risks
    fc_rows = []
    if forecast.get("nextMonthPoint") is not None:
        fc_rows.append(["Next Month Projection", _inr_txt(forecast["nextMonthPoint"]), f"{_inr_txt(forecast['nextMonthLow'])} – {_inr_txt(forecast['nextMonthHigh'])}" if forecast.get("nextMonthLow") is not None else "—", forecast.get("confidence", "Low")])
    if forecast.get("quarterPoint") is not None:
        fc_rows.append(["Quarter Outlook", _inr_txt(forecast["quarterPoint"]), "Run-rate adjusted", forecast.get("confidence", "Low")])
    if forecast.get("yearEndPoint") is not None:
        fc_rows.append(["Full-Year Outlook", _inr_txt(forecast["yearEndPoint"]), "FY Apr–Mar", forecast.get("confidence", "Low")])
    forecast_sec = {
        "takeaway": f"{forecast.get('label', 'Outlook')}: confidence is {forecast.get('confidence', 'Low')} ({forecast.get('reason', '')}).",
        "headers": ["Horizon", "Estimate", "Range / Basis", "Confidence"],
        "rows": fc_rows,
        "risks": [
            forecast.get("seasonalityNote", "Short sales history does not prove seasonal patterns."),
            "Free-goods changes should be tested carefully before broad rollout.",
            "All price and scheme changes require internal compliance review (including DPCO/NPPA and UCPMP).",
        ],
        "series": forecast.get("monthlySeries") or [],
    }

    # 13. Appendix
    appendix = {
        "takeaway": f"{disc.get('totalEntries', 0)} grouped billing check flag(s) listed for verification before final sign-off.",
        "discrepancies": [[e["id"], e["rule"], e["severity"], e["entityKey"], str(e["affectedRows"])] for e in (disc.get("entries") or [])[:25]],
        "definitions": [
            ["Net Sales (ex-GST)", "Sum of Item Amount excluding tax."],
            ["Gross Profit", "Net Sales minus total product cost (including free goods)."],
            ["Scheme Cost", "Free units multiplied by purchase rate."],
            ["Financial Year", "1 April to 31 March; ongoing months compared by per-day pace."],
            ["Compliance Note", "All price, discount, and promotional actions require internal compliance review (DPCO/NPPA and UCPMP)."],
        ],
    }

    return _dumps_safe({
        "cover": cover,
        "summary": summary,
        "scorecard": scorecard,
        "bridge": bridge,
        "productReview": product_review,
        "regionReview": region_review,
        "schemeReview": scheme_review,
        "priorityIssues": priority_issues,
        "whiteSpace": white_space_sec,
        "actionPlan": action_plan,
        "lastActions": last_actions,
        "forecast": forecast_sec,
        "appendix": appendix,
        "monthly": monthly,
        "regions": regions[:12],
    })

