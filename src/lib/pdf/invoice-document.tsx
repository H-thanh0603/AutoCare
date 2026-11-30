import {
  Document,
  Page,
  Text,
  View,
  StyleSheet,
} from "@react-pdf/renderer";

/* ------------------------------------------------------------------ */
/* Types                                                               */
/* ------------------------------------------------------------------ */

export interface InvoiceItemInput {
  sortOrder: number;
  description: string;
  unit: string;
  quantity: number;
  unitPrice: number;
  discountAmount: number;
  totalAmount: number;
}

export interface InvoiceDocumentProps {
  invoice: {
    code: string;
    invoiceFormSymbol: string;
    invoiceSerial: string | null;
    subtotal: number;
    discountAmount: number;
    taxAmount: number;
    totalAmount: number;
    paidAmount: number;
    issuedAt: Date | null;
    createdAt: Date;
  };
  garage: {
    name: string;
    address: string | null;
    phone: string | null;
    email: string | null;
    taxCode: string | null;
  };
  customer: {
    name: string;
    address: string | null;
    phone: string;
    email: string | null;
    taxCode?: string | null;
  };
  items: InvoiceItemInput[];
  totalInWords: string;
  taxRatePercent: number;
}

/* ------------------------------------------------------------------ */
/* Helpers                                                             */
/* ------------------------------------------------------------------ */

const fmt = (n: number) =>
  n.toLocaleString("vi-VN", { maximumFractionDigits: 0 });

/* ------------------------------------------------------------------ */
/* Styles                                                              */
/* ------------------------------------------------------------------ */

const s = StyleSheet.create({
  page: {
    padding: 40,
    fontSize: 10,
    fontFamily: "Helvetica",
    color: "#111",
  },

  /* Header */
  header: { marginBottom: 12 },
  garageName: { fontSize: 14, fontWeight: "bold", marginBottom: 2 },
  garageInfo: { fontSize: 9, color: "#444", lineHeight: 1.4 },

  /* Title */
  title: {
    fontSize: 13,
    fontWeight: "bold",
    textAlign: "center",
    marginTop: 16,
    marginBottom: 4,
    textDecoration: "underline",
  },

  /* Invoice meta */
  meta: { marginTop: 8, marginBottom: 12 },
  metaRow: { flexDirection: "row", justifyContent: "space-between", marginBottom: 2 },
  metaLabel: { fontSize: 9, color: "#555" },
  metaValue: { fontSize: 9, fontWeight: "bold" },

  /* Divider */
  divider: { borderTopWidth: 0.5, borderTopColor: "#ccc", marginVertical: 8 },

  /* Sections */
  section: { marginBottom: 10 },
  sectionTitle: { fontSize: 10, fontWeight: "bold", marginBottom: 4 },
  sectionText: { fontSize: 9, lineHeight: 1.5 },

  /* Table */
  table: { marginTop: 8 },
  tableHeader: {
    flexDirection: "row",
    borderBottomWidth: 0.5,
    borderBottomColor: "#999",
    paddingBottom: 4,
    marginBottom: 2,
  },
  tableRow: {
    flexDirection: "row",
    borderBottomWidth: 0.3,
    borderBottomColor: "#ddd",
    paddingVertical: 3,
    minHeight: 20,
  },
  th: { fontSize: 8, fontWeight: "bold", color: "#333" },
  td: { fontSize: 8.5 },

  colSTT: { width: 28, textAlign: "center" },
  colName: { width: 160 },
  colUnit: { width: 40, textAlign: "center" },
  colQty: { width: 35, textAlign: "right" },
  colPrice: { width: 65, textAlign: "right" },
  colTotal: { width: 75, textAlign: "right" },
  colVat: { width: 40, textAlign: "center" },
  colVatAmt: { width: 60, textAlign: "right" },

  /* Totals */
  totals: { marginTop: 10 },
  totalRow: { flexDirection: "row", justifyContent: "flex-end", marginBottom: 3 },
  totalLabel: { width: 200, textAlign: "right", fontSize: 9, marginRight: 8 },
  totalValue: { width: 100, textAlign: "right", fontSize: 9, fontWeight: "bold" },
  grandTotalRow: {
    flexDirection: "row",
    justifyContent: "flex-end",
    marginTop: 4,
    paddingTop: 4,
    borderTopWidth: 0.5,
    borderTopColor: "#999",
  },
  grandTotalLabel: { width: 200, textAlign: "right", fontSize: 10, fontWeight: "bold", marginRight: 8 },
  grandTotalValue: { width: 100, textAlign: "right", fontSize: 10, fontWeight: "bold" },

  /* Words */
  wordsRow: { marginTop: 8 },
  wordsLabel: { fontSize: 9, fontWeight: "bold" },
  wordsValue: { fontSize: 9, fontStyle: "italic" },

  /* Signatures */
  signatures: {
    flexDirection: "row",
    justifyContent: "space-between",
    marginTop: 40,
  },
  sigBlock: { width: "45%" },
  sigTitle: { fontSize: 9, fontWeight: "bold", marginBottom: 30 },
  sigName: { fontSize: 9 },
});

/* ------------------------------------------------------------------ */
/* Component                                                           */
/* ------------------------------------------------------------------ */

export function InvoiceDocument({
  invoice,
  garage,
  customer,
  items,
  totalInWords,
  taxRatePercent,
}: InvoiceDocumentProps) {
  const dateStr = invoice.issuedAt
    ? `Ngày ${invoice.issuedAt.getDate()} tháng ${invoice.issuedAt.getMonth() + 1} năm ${invoice.issuedAt.getFullYear()}`
    : `Ngày ${invoice.createdAt.getDate()} tháng ${invoice.createdAt.getMonth() + 1} năm ${invoice.createdAt.getFullYear()}`;

  return (
    <Document>
      <Page size="A4" style={s.page}>
        {/* ── Garage Header ── */}
        <View style={s.header}>
          <Text style={s.garageName}>{garage.name}</Text>
          <Text style={s.garageInfo}>
            {garage.address}
            {garage.phone ? ` | ĐT: ${garage.phone}` : ""}
            {garage.email ? ` | Email: ${garage.email}` : ""}
            {garage.taxCode ? ` | MST: ${garage.taxCode}` : ""}
          </Text>
        </View>

        <View style={s.divider} />

        {/* ── Title ── */}
        <Text style={s.title}>HÓA ĐƠN GIÁ TRỊ GIA TĂNG</Text>

        {/* ── Invoice Meta ── */}
        <View style={s.meta}>
          <View style={s.metaRow}>
            <Text style={s.metaLabel}>Ký hiệu mẫu số:</Text>
            <Text style={s.metaValue}>{invoice.invoiceFormSymbol}</Text>
          </View>
          {invoice.invoiceSerial && (
            <View style={s.metaRow}>
              <Text style={s.metaLabel}>Ký hiệu hóa đơn:</Text>
              <Text style={s.metaValue}>{invoice.invoiceSerial}</Text>
            </View>
          )}
          <View style={s.metaRow}>
            <Text style={s.metaLabel}>Số hóa đơn:</Text>
            <Text style={s.metaValue}>{invoice.code}</Text>
          </View>
          <View style={s.metaRow}>
            <Text style={s.metaLabel}>{dateStr}</Text>
          </View>
        </View>

        {/* ── Seller ── */}
        <View style={s.section}>
          <Text style={s.sectionTitle}>Người bán:</Text>
          <Text style={s.sectionText}>
            {garage.name}
            {"\n"}Địa chỉ: {garage.address || "—"}</Text>
          {garage.taxCode && (
            <Text style={s.sectionText}>Mã số thuế: {garage.taxCode}</Text>
          )}
        </View>

        {/* ── Buyer ── */}
        <View style={s.section}>
          <Text style={s.sectionTitle}>Người mua:</Text>
          <Text style={s.sectionText}>
            {customer.name}
            {"\n"}Địa chỉ: {customer.address || "—"}</Text>
          {"taxCode" in customer && customer.taxCode && (
            <Text style={s.sectionText}>Mã số thuế: {customer.taxCode}</Text>
          )}
        </View>

        {/* ── Items Table ── */}
        <View style={s.table}>
          <View style={s.tableHeader}>
            <Text style={[s.th, s.colSTT]}>STT</Text>
            <Text style={[s.th, s.colName]}>Tên hàng hóa, dịch vụ</Text>
            <Text style={[s.th, s.colUnit]}>ĐVT</Text>
            <Text style={[s.th, s.colQty]}>SL</Text>
            <Text style={[s.th, s.colPrice]}>Đơn giá</Text>
            <Text style={[s.th, s.colTotal]}>Thành tiền</Text>
            <Text style={[s.th, s.colVat]}>Thuế suất</Text>
            <Text style={[s.th, s.colVatAmt]}>Tiền thuế</Text>
          </View>

          {items.map((item) => {
            const vatAmt = Math.round(
              (item.totalAmount * taxRatePercent) / (100 + taxRatePercent),
            );
            return (
              <View key={item.sortOrder} style={s.tableRow}>
                <Text style={[s.td, s.colSTT]}>{item.sortOrder}</Text>
                <Text style={[s.td, s.colName]}>{item.description}</Text>
                <Text style={[s.td, s.colUnit]}>{item.unit || "Lần"}</Text>
                <Text style={[s.td, s.colQty]}>{item.quantity}</Text>
                <Text style={[s.td, s.colPrice]}>{fmt(item.unitPrice)}</Text>
                <Text style={[s.td, s.colTotal]}>{fmt(item.totalAmount)}</Text>
                <Text style={[s.td, s.colVat]}>{taxRatePercent}%</Text>
                <Text style={[s.td, s.colVatAmt]}>{fmt(vatAmt)}</Text>
              </View>
            );
          })}
        </View>

        {/* ── Totals ── */}
        <View style={s.totals}>
          <View style={s.totalRow}>
            <Text style={s.totalLabel}>Tổng cộng tiền thuế GTGT:</Text>
            <Text style={s.totalValue}>{fmt(invoice.taxAmount)}</Text>
          </View>
          {invoice.discountAmount > 0 && (
            <View style={s.totalRow}>
              <Text style={s.totalLabel}>Giảm giá:</Text>
              <Text style={s.totalValue}>-{fmt(invoice.discountAmount)}</Text>
            </View>
          )}
          <View style={s.grandTotalRow}>
            <Text style={s.grandTotalLabel}>Tổng tiền thanh toán:</Text>
            <Text style={s.grandTotalValue}>{fmt(invoice.totalAmount)}</Text>
          </View>
        </View>

        {/* ── Words ── */}
        <View style={s.wordsRow}>
          <Text style={s.wordsLabel}>Tổng số tiền bằng chữ: </Text>
          <Text style={s.wordsValue}>{totalInWords}</Text>
        </View>

        {/* ── Signatures ── */}
        <View style={s.signatures}>
          <View style={s.sigBlock}>
            <Text style={s.sigTitle}>Người mua (ký, ghi rõ họ tên)</Text>
            <Text style={s.sigName}>{customer.name}</Text>
          </View>
          <View style={s.sigBlock}>
            <Text style={s.sigTitle}>Người bán (ký, ghi rõ họ tên, dấu)</Text>
            <Text style={s.sigName}>{garage.name}</Text>
          </View>
        </View>
      </Page>
    </Document>
  );
};
