"""Air Force civilians in Utah (nearly all at Hill AFB), from OPM's Federal Workforce Data (data.opm.gov).

Run by hand from the "OPM workforce numbers" workflow. Downloads OPM's public monthly files (no key),
and writes totals only, never individual rows:
  OUT/schema.json   every dataset's columns, so the site's page can be built on real field names
  OUT/numbers.json  counts for Air Force civilians in Utah: the latest Employment month by each field,
                    and hires (Accessions) and departures (Separations) month by month
  OUT/SUMMARY.md    the same, readable in the workflow's summary
Groups of 10 or fewer people are left out, as OPM's own tables do.

Usage: python3 scripts/opm-workforce.py OUT_DIR [--months 12]
"""
import json
import os
import sys
import urllib.request

import duckdb

BASE = "https://data.opm.gov/api/v1/files"
MIN_GROUP = 11  # OPM suppresses groups of 10 or under
TOP = 25  # values kept per field
UTAH = ("UTAH", "UT", "49")


def fetch(url, path=None):
    req = urllib.request.Request(url, headers={"User-Agent": "WorkAtHill (workathill.com) OPM workforce numbers"})
    with urllib.request.urlopen(req, timeout=900) as r:
        if path is None:
            return r.read()
        with open(path, "wb") as f:
            while chunk := r.read(1 << 20):
                f.write(chunk)
    return path


def file_list(dataset):
    data = json.loads(fetch(f"{BASE}/{dataset}"))
    if isinstance(data, dict):  # tolerate a wrapped list
        data = next((v for v in data.values() if isinstance(v, list)), [])
    files = [f for f in data if str(f.get("current")).lower() == "true"]
    return sorted(files, key=lambda f: (str(f["year"]), str(f["month"]).zfill(2)))


def q(name):
    return '"' + name.replace('"', '""') + '"'


def find_filters(con, view, cols):
    """The Air Force and Utah conditions, found from the data itself (column names aren't published)."""
    text = [c for c, t in cols if "VARCHAR" in t.upper()]
    af_cols = []
    for c in text:
        if any(k in c.lower() for k in ("agency", "subelement", "department", "component")):
            n = con.execute(f"select count(*) from {view} where {q(c)} ilike '%air force%'").fetchone()[0]
            if n:
                af_cols.append(c)
    state_cols = [c for c, _ in cols if "state" in c.lower()]
    ut_cols = []
    for c in state_cols:
        n = con.execute(f"select count(*) from {view} where upper(cast({q(c)} as varchar)) in {UTAH}").fetchone()[0]
        if n:
            ut_cols.append(c)
    if not af_cols or not ut_cols:
        return None, af_cols, ut_cols
    # The narrowest Air Force column: a subelement named "Department of the Air Force", else any match.
    af = " or ".join(f"{q(c)} ilike '%air force%'" for c in af_cols)
    ut = " or ".join(f"upper(cast({q(c)} as varchar)) in {UTAH}" for c in ut_cols)
    return f"({af}) and ({ut})", af_cols, ut_cols


def diagnose(con, view, cols, af_cols):
    """Prints, to the run log, how the Air Force and location fields look, so the filters can be checked."""
    af = " or ".join(f"{q(c)} ilike '%air force%'" for c in af_cols) or "false"
    print(f"Air Force columns: {af_cols}; Air Force rows: {con.execute(f'select count(*) from {view} where {af}').fetchone()[0]:,}")
    for c in af_cols:
        print(f"  {c}:", con.execute(f"select {q(c)}, count(*) n from {view} where {q(c)} ilike '%air force%' group by 1 order by n desc limit 8").fetchall())
    for c, _ in cols:
        if any(k in c.lower() for k in ("state", "duty", "county", "cbsa", "city", "location", "locality", "country")):
            top = con.execute(f"select cast({q(c)} as varchar) v, count(*) n from {view} where {af} group by 1 order by n desc limit 12").fetchall()
            print(f"  Air Force rows by {c}:", [(v, n) for v, n in top if n >= MIN_GROUP])
            ut = con.execute(f"select count(*) from {view} where cast({q(c)} as varchar) ilike '%utah%' or upper(cast({q(c)} as varchar)) in {UTAH}").fetchone()[0]
            print(f"  All rows with Utah in {c}: {ut:,}")
    print(flush=True)


def counts(con, view, where, col):
    rows = con.execute(
        f"select cast({q(col)} as varchar) v, count(*) n from {view} where {where} group by 1 order by n desc, v limit {TOP}"
    ).fetchall()
    return [{"value": v, "count": n} for v, n in rows if n >= MIN_GROUP]


def main():
    if len(sys.argv) < 2:
        sys.exit("Usage: python3 scripts/opm-workforce.py OUT_DIR [--months 12]")
    out = sys.argv[1]
    months = int(sys.argv[sys.argv.index("--months") + 1]) if "--months" in sys.argv else 12
    if not 1 <= months <= 36:
        sys.exit("--months must be 1 to 36")
    os.makedirs(out, exist_ok=True)
    con = duckdb.connect()
    schema, numbers, md = {}, {"source": "https://data.opm.gov/", "minGroup": MIN_GROUP}, []

    # Employment: the latest month, every field broken down.
    emp = file_list("employment")[-1]
    path = fetch(f"{BASE}/employment/{emp['year']}/{emp['month']}/{emp['version']}/download", "/tmp/employment.parquet")
    con.execute(f"create view employment as select * from read_parquet('{path}')")
    cols = [(r[0], r[1]) for r in con.execute("describe employment").fetchall()]
    schema["employment"] = cols
    where, af_cols, ut_cols = find_filters(con, "employment", cols)
    print("COLUMNS:", ", ".join(f"{c} ({t})" for c, t in cols), flush=True)
    diagnose(con, "employment", cols, af_cols)
    numbers["employment"] = {"month": f"{emp['year']}-{str(emp['month']).zfill(2)}", "airForceColumns": af_cols, "utahColumns": ut_cols}
    md.append(f"# Air Force civilians in Utah (OPM Federal Workforce Data)\n\nEmployment month: {numbers['employment']['month']}. Groups under {MIN_GROUP} left out.\n")
    md.append(f"All federal rows in the file: {con.execute('select count(*) from employment').fetchone()[0]:,}\n")
    if where is None:
        md.append(f"**Could not find Air Force / Utah columns.** Air Force columns: {af_cols}; Utah columns: {ut_cols}. See schema.json.\n")
    else:
        total = con.execute(f"select count(*) from employment where {where}").fetchone()[0]
        numbers["employment"]["total"] = total
        md.append(f"**Air Force civilians in Utah: {total:,}**\n")
        fields = {}
        for c, _ in cols:
            distinct = con.execute(f"select count(distinct {q(c)}) from employment where {where}").fetchone()[0]
            if distinct <= 1 or distinct > 5000:
                continue
            fields[c] = {"distinct": distinct, "top": counts(con, "employment", where, c)}
        numbers["employment"]["fields"] = fields
        for c, f in fields.items():
            md.append(f"\n## {c} ({f['distinct']} values)\n")
            md.extend(f"- {r['value']}: {r['count']:,}" for r in f["top"][:12])

    # Accessions (hires) and Separations (departures): month by month, with a few breakdowns.
    for ds in ("accessions", "separations"):
        files = file_list(ds)[-months:]
        numbers[ds] = {"months": []}
        md.append(f"\n# {ds.capitalize()} by month\n")
        for i, f in enumerate(files):
            p = fetch(f"{BASE}/{ds}/{f['year']}/{f['month']}/{f['version']}/download", f"/tmp/{ds}.parquet")
            con.execute(f"create or replace view {ds} as select * from read_parquet('{p}')")
            dcols = [(r[0], r[1]) for r in con.execute(f"describe {ds}").fetchall()]
            if i == 0:
                schema[ds] = dcols
            w, _, _ = find_filters(con, ds, dcols)
            month = f"{f['year']}-{str(f['month']).zfill(2)}"
            n = con.execute(f"select count(*) from {ds} where {w}").fetchone()[0] if w else None
            entry = {"month": month, "count": n}
            if w and i == len(files) - 1:  # breakdowns for the newest month
                entry["fields"] = {}
                for c, _ in dcols:
                    if any(k in c.lower() for k in ("occupation", "pay_plan", "grade", "type", "category", "nature", "appointment", "age", "duty", "county", "cbsa", "city")):
                        entry["fields"][c] = counts(con, ds, w, c)
            numbers[ds]["months"].append(entry)
            md.append(f"- {month}: {n if n is not None else 'Air Force / Utah columns not found'}")
            os.remove(p)

    with open(os.path.join(out, "schema.json"), "w") as fh:
        json.dump(schema, fh, indent=1)
    with open(os.path.join(out, "numbers.json"), "w") as fh:
        json.dump(numbers, fh, indent=1)
    with open(os.path.join(out, "SUMMARY.md"), "w") as fh:
        fh.write("\n".join(md) + "\n")
    print("\n".join(md))


if __name__ == "__main__":
    main()
