function escapePdfText(value: string) {
  return value
    .replace(/\\/g, "\\\\")
    .replace(/\(/g, "\\(")
    .replace(/\)/g, "\\)")
    .replace(/[^\x20-\x7E]/g, " ")
    .replace(/[\r\n]/g, " ");
}

export function buildSaasInvoicePdfBuffer(input: {
  invoiceNumber: string;
  status: string;
  organizationName: string;
  legalName: string;
  gstin: string | null;
  email: string;
  planName: string;
  cycle: string;
  currency: string;
  subtotalPaise: number;
  taxPaise: number;
  totalPaise: number;
  periodStart: Date;
  periodEnd: Date;
  createdAt: Date;
  paidAt: Date | null;
}) {
  const date = (value: Date) => value.toISOString().slice(0, 10);
  const money = (paise: number) => `${input.currency} ${(paise / 100).toFixed(2)}`;
  const lines = [
    { text: "FITBOAT SAAS INVOICE", bold: true, size: 16 },
    { text: "FitBoat Platform Subscription", bold: true, size: 12 },
    { text: `Invoice: ${input.invoiceNumber}  |  Status: ${input.status}`, bold: true },
    { text: `Issued: ${date(input.createdAt)}  |  Paid: ${input.paidAt ? date(input.paidAt) : "Not paid"}` },
    { text: "--------------------------------------------------------------------------------" },
    { text: `Billed to: ${input.legalName || input.organizationName}`, bold: true },
    { text: `Email: ${input.email}` },
    { text: `GSTIN: ${input.gstin || "Not provided"}` },
    { text: "--------------------------------------------------------------------------------" },
    { text: `Plan: ${input.planName} (${input.cycle})` },
    { text: `Service period: ${date(input.periodStart)} to ${date(input.periodEnd)}` },
    { text: `Subtotal: ${money(input.subtotalPaise)}` },
    { text: `Tax: ${money(input.taxPaise)}` },
    { text: `Total: ${money(input.totalPaise)}`, bold: true, size: 12 },
    { text: "--------------------------------------------------------------------------------" },
    { text: "This invoice is for the FitBoat SaaS platform subscription." },
    { text: "It is separate from invoices issued by the gym to its members." },
  ];

  let y = 780;
  const ops = ["BT"];
  for (const line of lines) {
    ops.push(`${line.bold ? "/F2" : "/F1"} ${line.size ?? 10} Tf`);
    ops.push(`1 0 0 1 42 ${y} Tm`);
    ops.push(`(${escapePdfText(line.text)}) Tj`);
    y -= (line.size ?? 10) + 10;
  }
  ops.push("ET");
  const stream = ops.join("\n");
  const objects = [
    "1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n",
    "2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n",
    "3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 4 0 R /Resources << /Font << /F1 5 0 R /F2 6 0 R >> >> >>\nendobj\n",
    `4 0 obj\n<< /Length ${Buffer.byteLength(stream, "utf8")} >>\nstream\n${stream}\nendstream\nendobj\n`,
    "5 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n",
    "6 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>\nendobj\n",
  ];

  let pdf = "%PDF-1.4\n";
  const offsets = [0];
  for (const object of objects) {
    offsets.push(Buffer.byteLength(pdf, "utf8"));
    pdf += object;
  }
  const xrefOffset = Buffer.byteLength(pdf, "utf8");
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (let index = 1; index <= objects.length; index += 1) {
    pdf += `${String(offsets[index]).padStart(10, "0")} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF`;
  return Buffer.from(pdf, "utf8");
}
