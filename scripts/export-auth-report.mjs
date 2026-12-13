import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";

const root = process.cwd();
const reportHtml = resolve(root, "reports/Ishtirak-Authentication-Report.html");
const reportPdf = resolve(root, "reports/Ishtirak-Authentication-Report.pdf");
const edgeCandidates = [
  "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
  "C:/Program Files (x86)/Microsoft/Edge/Application/159.0.4402.55/msedge.exe",
];
const edgePath = edgeCandidates.find(existsSync);

if (!edgePath) throw new Error("Microsoft Edge was not found on this machine.");
if (!existsSync(reportHtml)) throw new Error(`Report source not found: ${reportHtml}`);

const profile = mkdtempSync(join(tmpdir(), "ishtirak-report-pdf-"));
const result = spawnSync(
  edgePath,
  [
    "--headless=new",
    "--disable-gpu",
    "--no-first-run",
    "--no-pdf-header-footer",
    `--user-data-dir=${profile}`,
    `--print-to-pdf=${reportPdf}`,
    pathToFileURL(reportHtml).href,
  ],
  { stdio: "inherit", timeout: 60_000 }
);

if (result.error) throw result.error;
if (result.status !== 0) {
  throw new Error(`Edge PDF export exited with status ${result.status}.`);
}
if (!existsSync(reportPdf)) throw new Error("Edge completed without creating the PDF.");

console.log(`Created ${reportPdf} (${statSync(reportPdf).size} bytes).`);