# Kế hoạch triển khai 3 tính năng cho AutoCare

## Tính năng 1: Hóa đơn điện tử (E-invoice PDF theo TT 78)

### Phạm vi
Xuất PDF hóa đơn GTGT đạt chuẩn Thông tư 39/2014/TT-BTC, Nghị định 123/2020/NĐ-CP. **Không** tích hợp API nhà cung cấp (VNPT/Viettel) — chỉ xuất PDF hợp lệ.

### Files cần tạo/sửa

| File | Hành động | Mô tả |
|------|-----------|-------|
| `src/lib/pdf/invoice-document.tsx` | TẠO MỚI | Template PDF hóa đơn GTGT theo layout chuẩn |
| `src/lib/pdf/number-to-words.ts` | TẠO MỚI | Chuyển số tiền VND sang chữ tiếng Việt |
| `src/app/api/pdf/invoice/[id]/route.ts` | TẠO MỚI | API route xuất PDF hóa đơn |
| `src/features/invoices/invoice-panel.tsx` | SỬA | Thêm nút "Xuất PDF" |
| `src/features/invoices/invoice-actions.tsx` | SỬA | Thêm nút "Xuất PDF" |
| `prisma/schema.prisma` | SỬA | Thêm fields: `invoiceFormSymbol`, `invoiceSerial` vào Invoice |
| `prisma/migrations/` | TẠO MỚI | Migration cho schema changes |

### Layout PDF hóa đơn (TT 78)

```
┌──────────────────────────────────────────────────┐
│  [Logo] TÊN GARAGE                                │
│  Địa chỉ: ... | MST: ... | ĐT: ...               │
│──────────────────────────────────────────────────│
│        HÓA ĐƠN GIÁ TRỊ GIA TĂNG                  │
│  Ký hiệu mẫu số: 1                               │
│  Ký hiệu hóa đơn: 1C26TAA                        │
│  Số hóa đơn: 00000001                             │
│  Ngày ... tháng ... năm 2026                     │
│──────────────────────────────────────────────────│
│  Người bán: [Tên garage]                          │
│  Địa chỉ: [Địa chỉ garage]                        │
│  Mã số thuế: [MST garage]                         │
│──────────────────────────────────────────────────│
│  Người mua: [Tên khách hàng]                      │
│  Địa chỉ: [Địa chỉ khách]                         │
│  Mã số thuế: [MST khách - nếu có]                 │
│──────────────────────────────────────────────────│
│  STT | Hàng hóa/DV | ĐVT | SL | Đơn giá | Thành  │
│      |             |     |    | (chưa thuế) | tiền │
│      | Thuế suất GTGT | Tiền thuế GTGT            │
│  ────┼──────────────┼───┼───┼─────────┼──────────│
│   1  | Bảo dưỡng    | Lần| 1 | 1.850k  | 1.850k  │
│      |    8%        | 148k                           │
│  ────┼──────────────┼───┼───┼─────────┼──────────│
│   2  | Dầu Mobil 1  | Cái| 1 | 1.650k  | 1.650k  │
│      |    8%        | 132k                           │
│──────────────────────────────────────────────────│
│  Tổng cộng tiền thuế GTGT:      280.000           │
│  Tổng tiền thanh toán:        3.800.000           │
│  (Bằng chữ: Ba triệu tám trăm nghìn đồng chẵn)    │
│──────────────────────────────────────────────────│
│  Người mua (ký, ghi rõ họ tên)  Người bán (ký,    │
│                                  ghi rõ họ tên,    │
│                                  dấu)              │
└──────────────────────────────────────────────────┘
```

### Chi tiết implementation

**1. `src/lib/pdf/number-to-words.ts`**
- Hàm `numberToVietnameseWords(n: number): string`
- Xử lý: đơn vị, chục, trăm, nghìn, triệu, tỷ
- Ví dụ: `3800000` → `"Ba triệu tám trăm nghìn đồng chẵn"`

**2. `src/lib/pdf/invoice-document.tsx`**
- Dùng `@react-pdf/renderer` (đã có trong project)
- Component `<InvoiceDocument>` nhận props: invoice, garage, customer, items
- Layout A4 portrait, font Helvetica (hoặc registered Vietnamese font)
- Sections: Header → Title → Seller → Buyer → Items table → Totals → Signatures
- Format tiền: `Intl.NumberFormat('vi-VN')`

**3. Schema additions**
```prisma
model Invoice {
  // ... existing fields
  invoiceFormSymbol String @default("1")  // 1=GTGT, 2=Bán hàng
  invoiceSerial     String?               // VD: 1C26TAA
}
```

**4. API route `api/pdf/invoice/[id]`**
- GET request → return PDF stream
- Query param: `?download=true` để force download
- Validate permission: `invoice:read`

---

## Tính năng 2: PWA đầy đủ + Offline

### Phạm vi
- PWA manifest + service worker
- Offline caching cho các trang đã truy cập
- Responsive menu cho mobile (hamburger sidebar)
- Installable trên điện thoại

### Files cần tạo/sửa

| File | Hành động | Mô tả |
|------|-----------|-------|
| `public/manifest.json` | TẠO MỚI | PWA manifest với icon, theme color |
| `public/icon-192.png` | TẠO MỚI | App icon 192x192 |
| `public/icon-512.png` | TẠO MỚI | App icon 512x512 |
| `public/sw.js` | TẠO MỚI | Service worker với cache strategies |
| `src/app/layout.tsx` | SỬA | Thêm manifest link, service worker register |
| `src/app/(dashboard)/layout.tsx` | SỬA | Thêm mobile hamburger menu |
| `src/components/mobile-sidebar.tsx` | TẠO MỚI | Sidebar component cho mobile |
| `next.config.ts` | SỬA | Thêm PWA headers |

### PWA Manifest

```json
{
  "name": "AutoCare - Quản lý Garage",
  "short_name": "AutoCare",
  "description": "Quản lý sửa chữa, bảo dưỡng xe ô tô",
  "start_url": "/bang-dieu-khien",
  "display": "standalone",
  "background_color": "#ffffff",
  "theme_color": "#2563eb",
  "orientation": "portrait-primary",
  "icons": [
    { "src": "/icon-192.png", "sizes": "192x192", "type": "image/png" },
    { "src": "/icon-512.png", "sizes": "512x512", "type": "image/png" }
  ]
}
```

### Service Worker Strategy

```
Cache-first:
  - Static assets (JS, CSS, fonts, images)
  - API routes cho dashboard data

Network-first:
  - Server actions (mutations)
  - Real-time data (appointments, repair orders)

Offline fallback:
  - Trang đã cache → hiển thị bản cached
  - Trang chưa cache → "Không có kết nối mạng"
```

### Responsive Mobile Layout

```
Mobile (< 768px):
┌─────────────────────┐
│ ☰  AutoCare    🔔 👤│  ← Header với hamburger
├─────────────────────┤
│                     │
│   Main content      │
│   (full width)      │
│                     │
├─────────────────────┤
│ 📊 📅 🔧 📋 💰     │  ← Bottom tab bar
└─────────────────────┘

Desktop (>= 768px):
┌──────┬──────────────┐
│      │  Header      │
│ Side │──────────────│
│ bar  │  Content     │
│      │              │
└──────┴──────────────┘
```

---

## Tính năng 3: Dashboard Doanh thu/Thu chi đầy đủ

### Phạm vi
Dashboard tài chính cho chủ garage với biểu đồ, phân tích xu hướng, cảnh báo.

### Files cần tạo/sửa

| File | Hành động | Mô tả |
|------|-----------|-------|
| `src/app/(dashboard)/tai-chinh/page.tsx` | TẠO MỚI | Trang dashboard tài chính |
| `src/features/finance/actions.ts` | TẠO MỚI | Server actions cho financial data |
| `src/features/finance/reports-service.ts` | TẠO MỚI | Service layer tính toán tài chính |
| `src/features/finance/revenue-chart.tsx` | TẠO MỚI | Biểu đồ doanh thu (recharts) |
| `src/features/finance/payment-breakdown.tsx` | TẠO MỚI | Biểu đồ phân bổ thanh toán |
| `src/features/finance/aging-report.tsx` | TẠO MỚI | Báo cáo hóa đơn quá hạn |
| `src/features/finance/summary-cards.tsx` | TẠO MỚI | Cards KPI tài chính |
| `src/features/dashboard/nav.ts` | SỬA | Thêm nav item "Tài chính" |
| `prisma/seed.ts` | SỬA | Thêm dữ liệu mẫu tài chính |

### Layout Dashboard Tài chính

```
┌──────────────────────────────────────────────────┐
│  📊 TỔNG QUAN TÀI CHÍNH                          │
│  [7 ngày] [30 ngày] [Quý] [Năm] [Tùy chọn]       │
├──────────────────────────────────────────────────┤
│  ┌──────────┐ ┌──────────┐ ┌──────────┐ ┌──────┐│
│  │ Tổng thu │ │ Tổng chi │ │ Lợi nhuận│ │ Công ││
│  │  45.2tr  │ │  28.1tr  │ │  17.1tr  │ │nợ 8tr││
│  │  +12% ↑  │ │  +5% ↑   │ │  +18% ↑  │ │-3tr ↓││
│  └──────────┘ └──────────┘ └──────────┘ └──────┘│
├──────────────────────────────────────────────────┤
│  📈 DOANH THU THEO NGÀY                          │
│  ┌────────────────────────────────────────────┐  │
│  │  [Biểu đồ đường doanh thu 30 ngày]         │  │
│  │  ████░░░░████░░░████████░░░░░████          │  │
│  │  01  05  10  15  20  25  30               │  │
│  └────────────────────────────────────────────┘  │
├──────────────────────────────────────────────────┤
│  💳 PHÂN BỔ THANH TOÁN        │  ⚠️ CÔNG NỢ    │
│  ┌────────────────────────┐   │  QUÁ HẠN       │
│  │  [Pie chart]           │   │  ┌────────────┐│
│  │  Tiền mặt: 35%         │   │  │ INV-001    ││
│  │  Chuyển khoản: 45%     │   │  │ 2.5tr - 30d ││
│  │  Thẻ: 15%              │   │  │ INV-002    ││
│  │  Khác: 5%              │   │  │ 1.8tr - 15d ││
│  └────────────────────────┘   │  └────────────┘│
├──────────────────────────────────────────────────┤
│  📋 TOP DỊCH VỤ / LỆNH SỬA CHUA                 │
│  ┌────────────────────────────────────────────┐  │
│  │  1. Bảo dưỡng Cấp B     - 12.5tr (28%)   │  │
│  │  2. Thay dầu nhớt        - 8.2tr  (18%)   │  │
│  │  3. Sửa điều hòa          - 6.1tr  (14%)   │  │
│  │  4. Thay má phanh         - 4.8tr  (11%)   │  │
│  │  5. Cân chỉnh bánh xe    - 3.2tr  (7%)    │  │
│  └────────────────────────────────────────────┘  │
└──────────────────────────────────────────────────┘
```

### Data Model queries

**1. Revenue by period**
```sql
-- Tổng thu theo khoảng thời gian
SELECT
  DATE_TRUNC('day', paid_at) as date,
  SUM(CASE WHEN type = 'PAYMENT' THEN amount ELSE 0 END) as collected,
  SUM(CASE WHEN type = 'REFUND' THEN amount ELSE 0 END) as refunded,
  SUM(CASE WHEN type = 'DEPOSIT' THEN amount ELSE 0 END) as deposits
FROM payments
WHERE garage_id = ? AND paid_at BETWEEN ? AND ?
GROUP BY DATE_TRUNC('day', paid_at)
ORDER BY date;
```

**2. Payment method breakdown**
```sql
-- Phân bổ theo phương thức thanh toán
SELECT method, SUM(amount) as total
FROM payments
WHERE type = 'PAYMENT' AND paid_at BETWEEN ? AND ?
GROUP BY method;
```

**3. Outstanding invoices (aging)**
```sql
-- Hóa đơn chưa thanh toán / quá hạn
SELECT
  i.code, i.total_amount, i.paid_amount,
  i.due_at, EXTRACT(DAY FROM NOW() - i.due_at) as days_overdue,
  c.name as customer_name
FROM invoices i
JOIN customers c ON c.id = i.customer_id
WHERE i.status IN ('ISSUED', 'PARTIALLY_PAID', 'OVERDUE')
  AND i.garage_id = ?
ORDER BY i.due_at ASC;
```

**4. Top services by revenue**
```sql
-- Top dịch vụ theo doanh thu
SELECT
  qi.description,
  SUM(qi.total_amount) as revenue,
  COUNT(DISTINCT q.repair_order_id) as order_count
FROM quotation_items qi
JOIN quotations q ON q.id = qi.quotation_id
JOIN invoices inv ON inv.repair_order_id = q.repair_order_id
WHERE inv.status = 'PAID' AND q.garage_id = ?
GROUP BY qi.description
ORDER BY revenue DESC
LIMIT 10;
```

**5. Estimated profit**
```sql
-- Lợi nhuận ước tính = Doanh thu - Giá vốn hàng bán (phụ tùng)
SELECT
  SUM(p.amount) as revenue,
  SUM(CASE WHEN it.type = 'ISSUE' THEN it.unit_cost * ABS(it.quantity) ELSE 0 END) as cogs,
  SUM(p.amount) - SUM(CASE WHEN it.type = 'ISSUE' THEN it.unit_cost * ABS(it.quantity) ELSE 0 END) as gross_profit
FROM payments p
JOIN invoices inv ON inv.id = p.invoice_id
LEFT JOIN repair_orders ro ON ro.id = inv.repair_order_id
LEFT JOIN inventory_transactions it ON it.repair_order_id = ro.id
WHERE p.type = 'PAYMENT' AND p.paid_at BETWEEN ? AND ?
  AND p.garage_id = ?;
```

### Dependencies cần thêm

```bash
pnpm add recharts    # Biểu đồ React (lightweight, không cần D3)
```

---

## Thứ tự triển khai

| Bước | Tính năng | Thời gian ước tính |
|------|-----------|-------------------|
| 1 | Schema changes + Migration | 15 phút |
| 2 | Number-to-words utility | 15 phút |
| 3 | Invoice PDF template | 45 phút |
| 4 | Invoice PDF API + UI buttons | 30 phút |
| 5 | PWA manifest + service worker | 30 phút |
| 6 | Mobile responsive layout | 45 phút |
| 7 | Financial reports service | 30 phút |
| 8 | Financial dashboard UI | 60 phút |
| 9 | Seed data + tests | 15 phút |

**Tổng: ~5 giờ**

## Verification

- `pnpm typecheck` — Không có lỗi TypeScript
- `pnpm lint` — Không có lint errors
- `pnpm build` — Build thành công
- Mở `/hoa-don` → Nhấn "Xuất PDF" → File PDF tải về đúngformat
- Mở trên Chrome mobile → Thấy nút "Thêm vào màn hình chính"
- Mở `/tai-chinh` → Thấy biểu đồ, KPI cards, aging report
