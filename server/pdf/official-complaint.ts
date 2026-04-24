import PDFDocument from "pdfkit";
import type { Report } from "../../shared/schema";

function safeText(v: unknown, fallback = "N/A"): string {
  if (typeof v !== "string") return fallback;
  const t = v.trim();
  return t.length ? t : fallback;
}

function fmtDateTime(d: Date): string {
  // en-IN keeps it familiar for the target audience; include time for auditability.
  return d.toLocaleString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function writeOfficialComplaintPdfToStream(params: {
  report: Report;
  stream: NodeJS.WritableStream;
  generatedAt?: Date;
}): void {
  const { report, stream } = params;
  const generatedAt = params.generatedAt ?? new Date();

  const doc = new PDFDocument({
    size: "A4",
    margins: { top: 48, bottom: 48, left: 48, right: 48 },
    info: {
      Title: `CivicSankalp Official Complaint - ${report.id}`,
      Author: "CivicSankalp",
    },
  });

  doc.pipe(stream);

  // Header
  doc.font("Helvetica-Bold").fontSize(16).text("CivicSankalp — Official Action Kit", { align: "left" });
  doc.moveDown(0.3);
  doc.font("Helvetica").fontSize(10).fillColor("#374151");
  doc.text(`Complaint PDF generated: ${fmtDateTime(generatedAt)}`);
  doc.moveDown(0.8);

  doc
    .fillColor("#111827")
    .font("Helvetica-Bold")
    .fontSize(12)
    .text("Header (Verification & Priority)");
  doc.moveDown(0.4);

  const createdAt = new Date(report.createdAt);
  const gpsVerifiedTimestamp = `${fmtDateTime(createdAt)} (ISO: ${createdAt.toISOString()})`;
  const priorityScore = Number.isFinite(report.priority) ? `${report.priority}/10` : "N/A";

  doc.font("Helvetica").fontSize(11).fillColor("#111827");
  doc.text(`Report ID: ${report.id}`);
  doc.text(`AI-Calculated Priority Score: ${priorityScore}`);
  doc.text(`GPS-Verified Timestamp: ${gpsVerifiedTimestamp}`);
  doc.text(
    `GPS Coordinates: ${Number(report.latitude).toFixed(6)}, ${Number(report.longitude).toFixed(6)}`,
  );
  doc.moveDown(0.8);

  // Complaint letter
  doc.font("Helvetica-Bold").fontSize(12).text("Complaint");
  doc.moveDown(0.4);

  const reporterDisplay = report.isAnonymous ? "Anonymous Citizen" : safeText(report.reporterName, "Citizen");
  const ward = typeof report.wardNumber === "string" && report.wardNumber.trim() ? report.wardNumber.trim() : null;

  doc.font("Helvetica").fontSize(11);
  doc.text(`Subject: Civic Issue Complaint — ${safeText(report.title, "Civic Issue")}`);
  doc.moveDown(0.4);
  doc.text("To,");
  doc.text("The Concerned Municipal/Local Authority,");
  doc.text("Government of India");
  doc.moveDown(0.6);

  doc.text("Respected Sir/Madam,");
  doc.moveDown(0.5);
  doc.text(
    `I, ${reporterDisplay}, would like to bring to your attention the following civic issue reported through CivicSankalp for review and action.`,
    { lineGap: 2 },
  );
  doc.moveDown(0.6);

  doc.font("Helvetica-Bold").text("Issue Summary");
  doc.font("Helvetica");
  doc.text(`- Category: ${safeText(report.category)}`);
  doc.text(`- Location: ${safeText(report.address, "Unknown location")}`);
  if (ward) doc.text(`- Ward / Jurisdiction: ${ward}`);
  doc.text(`- Current Status (platform): ${safeText(report.status)}`);
  doc.moveDown(0.3);
  doc.text("Description:", { continued: false });
  doc.text(safeText(report.description, ""), { lineGap: 2 });
  doc.moveDown(0.6);

  if (report.aiSummary || report.aiPriorityReason) {
    doc.font("Helvetica-Bold").text("AI Context (Non-binding)");
    doc.font("Helvetica");
    if (report.aiSummary) doc.text(`- Summary: ${report.aiSummary}`, { lineGap: 2 });
    if (report.aiPriorityReason) doc.text(`- Priority Rationale: ${report.aiPriorityReason}`, { lineGap: 2 });
    doc.moveDown(0.6);
  }

  doc.font("Helvetica-Bold").text("Requested Action");
  doc.font("Helvetica");
  doc.text("Kindly inspect and resolve the issue at the earliest and provide an official update on the action taken.");
  doc.moveDown(0.8);

  // Resolution requirements (explicitly requested)
  doc.font("Helvetica-Bold").text("Resolution Requirements");
  doc.font("Helvetica");
  doc.text(
    "This case requires a photographic proof-of-fix and community validation for closure.",
    { lineGap: 2 },
  );
  doc.moveDown(0.8);

  // Disclaimer (important)
  doc.font("Helvetica-Bold").fillColor("#991B1B").text("Disclaimer");
  doc.font("Helvetica").fillColor("#111827");
  doc.text(
    "This is a citizen-generated document intended for civic awareness and follow-up. It is not an official government document and does not guarantee official action.",
    { lineGap: 2 },
  );
  doc.moveDown(0.8);

  doc.text("Sincerely,");
  doc.text(reporterDisplay);
  doc.text(`Report link/reference: ${report.id}`);

  doc.end();
}

