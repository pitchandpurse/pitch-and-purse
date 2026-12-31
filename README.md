# pitch-and-purse

## Academy reports

Academy sections on the 42 European club pages are built from the Academy Scout markdown reports in `data/academy/reports/`.

To refresh them, drop the new `{slug}-YYYY-MM-DD.md` files into that folder, including `method-YYYY-MM-DD.md`, then run:

```bash
python3 scripts/build-academy.py
```

The script writes `data/academy/{slug}.json` and regenerates `academy-method.html`. Report filenames `fc-porto`, `sc-braga` and `hoffenheim` are stored as `porto`, `braga` and `tsg-1899-hoffenheim`. A missing rating or timeline is written as `not assessed`. Commit the generated JSON with the reports.
