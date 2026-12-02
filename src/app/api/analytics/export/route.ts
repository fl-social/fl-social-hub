import { NextResponse, type NextRequest } from "next/server";
import ExcelJS from "exceljs";
import { currentMember } from "@/lib/session";
import { analyticsFor } from "@/lib/analytics";
import { platformById } from "@/lib/platforms";
import { dateClock } from "@/lib/clock";

export const maxDuration = 30;

const csvCell = (v: unknown) => {
  const s = v === null || v === undefined ? "" : String(v);
  // Quote everything; neutralise formula injection when opened in a spreadsheet.
  const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
  return `"${safe.replace(/"/g, '""')}"`;
};

const ACCENT = "FF6C63FF";
const LAVENDER = "FFF2EDF9";
const LIME = "FFDDF24C";

/** Download analytics for the current view as CSV or Excel. */
export async function GET(req: NextRequest) {
  const me = await currentMember();
  if (!me) return NextResponse.json({ error: "Please sign in." }, { status: 401 });
  const sp = req.nextUrl.searchParams;
  const format = sp.get("format") === "xlsx" ? "xlsx" : "csv";
  const a = await analyticsFor(me, {
    from: sp.get("from") ?? undefined,
    to: sp.get("to") ?? undefined,
    range: sp.get("range") ?? undefined,
    platform: sp.get("platform") ?? undefined,
    cmp: sp.get("cmp") ?? undefined,
    cfrom: sp.get("cfrom") ?? undefined,
    cto: sp.get("cto") ?? undefined,
    group: sp.get("group") ?? undefined,
  });
  const cmp = a.compare;
  const platformName = a.range.platform ? platformById(a.range.platform)?.name : "All platforms";
  const base = `fl-social-hub-analytics_${a.range.fromIso}_to_${a.range.toIso}${a.range.platform ? `_${a.range.platform}` : ""}`;
  const fmtDate = (isoStr: string) => dateClock(isoStr, { day: "numeric", month: "short", year: "numeric" });

  if (format === "csv") {
    const header = ["Date", "Title", "Status", "Platforms", "Created by", "Approved by"];
    const lines = [header, ...a.rows.map((r) => [fmtDate(r.date), r.title, r.status, r.platforms, r.author, r.approvedBy])];
    const body = "﻿" + lines.map((l) => l.map(csvCell).join(",")).join("\r\n");
    return new NextResponse(body, {
      headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="${base}.csv"` },
    });
  }

  const wb = new ExcelJS.Workbook();
  wb.creator = "FL Social Hub";
  wb.created = new Date();
  const headerRow = (ws: ExcelJS.Worksheet, row: number) => {
    const r = ws.getRow(row);
    r.font = { bold: true, color: { argb: "FFFFFFFF" } };
    r.eachCell((c) => { c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: ACCENT } }; });
  };

  // Summary
  const s = wb.addWorksheet("Summary", { views: [{ showGridLines: false }] });
  s.columns = [{ width: 34 }, { width: 22 }, { width: 24 }, { width: 14 }];
  s.mergeCells("A1:D1");
  s.getCell("A1").value = "FL Social Hub · Analytics";
  s.getCell("A1").font = { bold: true, size: 18, color: { argb: ACCENT } };
  s.getCell("A2").value = `${a.range.label} · ${platformName} · ${a.groupName}`;
  s.getCell("A2").font = { italic: true, color: { argb: "FF666666" } };
  if (cmp) {
    s.getCell("A3").value = `Compared with ${cmp.label}`;
    s.getCell("A3").font = { italic: true, color: { argb: "FF666666" } };
  }
  s.addRow([]);
  s.addRow(["Measure", a.range.label, cmp ? cmp.label : "", cmp ? "Change" : ""]);
  headerRow(s, 5);
  const pct = (now: number, was?: number) => (was === undefined ? "" : was === 0 ? (now ? "new" : "0%") : `${now >= was ? "+" : ""}${Math.round(((now - was) / was) * 100)}%`);
  const hrs = (h: number | null) => (h === null ? "—" : Math.round(h * 10) / 10);
  const kpis: (string | number)[][] = [
    ["Posts", a.totals.posts, cmp?.totals.posts ?? "", pct(a.totals.posts, cmp?.totals.posts)],
    ["Fully published", a.totals.published, cmp?.totals.published ?? "", pct(a.totals.published, cmp?.totals.published)],
    ["Channel posts delivered", a.totals.delivered, cmp?.totals.delivered ?? "", pct(a.totals.delivered, cmp?.totals.delivered)],
    ["Failed channel posts", a.totals.failed, cmp?.totals.failed ?? "", pct(a.totals.failed, cmp?.totals.failed)],
    ["Average time to approve (hours)", hrs(a.totals.avgApprovalHours), cmp ? hrs(cmp.totals.avgApprovalHours) : "", ""],
  ];
  kpis.forEach((k, i) => {
    const r = s.addRow(k);
    if (i % 2 === 0) r.eachCell((c) => { c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: LAVENDER } }; });
  });
  s.addRow([]);
  s.addRow(["Status", a.range.label, cmp ? cmp.label : ""]);
  headerRow(s, s.rowCount);
  a.byStatus.forEach((x) => s.addRow([x.label, x.count, x.compareCount ?? ""]));
  s.addRow([]);
  const note = s.addRow(["Views, reach, likes and followers will be added once the platform accounts are connected."]);
  note.font = { italic: true, color: { argb: "FF888888" } };

  // By platform, with in-cell data bars
  const p = wb.addWorksheet("By platform");
  p.columns = [
    { header: "Platform", width: 18 }, { header: "Posts", width: 12 }, { header: "Delivered", width: 12 },
    ...(cmp ? [{ header: `Posts (${cmp.label})`, width: 26 }, { header: "Change", width: 12 }] : []),
  ];
  headerRow(p, 1);
  a.byPlatform.forEach((x) => p.addRow([x.name, x.count, x.delivered, ...(cmp ? [x.compareCount ?? 0, pct(x.count, x.compareCount ?? 0)] : [])]));
  if (a.byPlatform.length)
    p.addConditionalFormatting({
      ref: `B2:B${a.byPlatform.length + 1}`,
      rules: [{ type: "dataBar", priority: 1, cfvo: [{ type: "min" }, { type: "max" }], color: { argb: ACCENT } } as unknown as ExcelJS.ConditionalFormattingRule],
    });

  // Trend
  const t = wb.addWorksheet("Trend");
  t.columns = [{ header: a.series.unit === "week" ? "Week starting" : "Day", width: 16 }, { header: "Posts", width: 10 }, { header: "Published", width: 12 }];
  headerRow(t, 1);
  a.series.buckets.forEach((b) => {
    const r = t.addRow([b.start, b.count, b.published]);
    r.getCell(1).numFmt = "d mmm yyyy";
  });
  if (cmp) {
    const ct = wb.addWorksheet("Trend (compared)");
    ct.columns = [{ header: cmp.series.unit === "week" ? "Week starting" : "Day", width: 16 }, { header: "Posts", width: 10 }, { header: "Published", width: 12 }];
    headerRow(ct, 1);
    cmp.series.buckets.forEach((b) => { ct.addRow([b.start, b.count, b.published]).getCell(1).numFmt = "d mmm yyyy"; });
    ct.views = [{ state: "frozen", ySplit: 1 }];
  }

  // Contributors
  const c = wb.addWorksheet("Contributors");
  c.columns = [{ header: "Name", width: 26 }, { header: "Team", width: 18 }, { header: "Posts", width: 10 }];
  headerRow(c, 1);
  a.contributors.forEach((x) => c.addRow([x.name, x.team ?? "", x.count]));

  // Every post
  const all = wb.addWorksheet("Posts");
  all.columns = [
    { header: "Date", width: 20 }, { header: "Title", width: 44 }, { header: "Status", width: 18 },
    { header: "Platforms", width: 32 }, { header: "Created by", width: 22 }, { header: "Approved by", width: 22 },
  ];
  headerRow(all, 1);
  a.rows.forEach((r, i) => {
    const row = all.addRow([new Date(r.date), r.title, r.status, r.platforms, r.author, r.approvedBy]);
    row.getCell(1).numFmt = "d mmm yyyy hh:mm";
    if (r.status === "Published") row.getCell(3).fill = { type: "pattern", pattern: "solid", fgColor: { argb: LIME } };
    if (i % 2 === 1) row.getCell(2).fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF7F7F7" } };
  });
  all.autoFilter = { from: "A1", to: "F1" };
  for (const ws of [p, t, c, all]) ws.views = [{ state: "frozen", ySplit: 1 }];

  const buf = await wb.xlsx.writeBuffer();
  return new NextResponse(new Uint8Array(buf as ArrayBuffer), {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="${base}.xlsx"`,
    },
  });
}
