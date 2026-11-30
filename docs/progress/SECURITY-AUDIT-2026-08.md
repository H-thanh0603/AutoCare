# Đợt audit bảo mật & đúng-đắn 2026-08 — phát hiện, sửa chữa, bằng chứng

Audit toàn diện codebase (static + chạy thật trên Docker Postgres) trước khi thương mại hóa.
Mỗi phát hiện có mức độ, vị trí, cách sửa và regression test tương ứng.

## CRITICAL — đã sửa

### C1. Đăng ký tài khoản tự động chiếm hồ sơ khách hàng theo SĐT (account takeover)
- **Trước**: `registerCustomer` gọi `claimCustomerRecordsByPhone` ngay khi đăng ký, liên kết mọi
  hồ sơ `Customer` chưa có chủ trùng SĐT ở MỌI garage — không cần xác thực. Bất kỳ ai nhập SĐT
  nạn nhân đều xem được xe/lịch sử/báo giá/hóa đơn của nạn nhân.
- **Sau**: đăng ký không liên kết gì cả. Liên kết chỉ qua luồng OTP đã có sẵn
  (`src/features/auth/phone-claim.ts` — bcrypt OTP, TTL, giới hạn số lần thử).
- **Test**: `security-regressions.test.ts` — "registration must not auto-claim".

### C2. Callback VNPay ghi thanh toán vào hóa đơn sai garage (cross-tenant corruption)
- **Trước**: route return tra cứu `findFirst({ where: { code } })` trong khi mã hóa đơn chỉ unique
  theo từng garage (`INV-2026-0001` tồn tại ở mọi garage). Thanh toán của garage A có thể ghi vào
  hóa đơn garage B. Thêm: chỉ có return URL trình duyệt (không có IPN), idempotency ngoài
  transaction, `sum(payments)` lệch `paidAmount`, không kiểm tra trạng thái, không audit.
- **Sau**: kiến trúc lại hoàn toàn —
  - Bảng `vnpay_transactions`: mỗi phiên thanh toán tạo `txnRef` unique toàn cục TRƯỚC khi redirect,
    map chính xác 1 garage + 1 invoice + số tiền kỳ vọng. Callback resolve qua txnRef, không bao giờ
    qua mã hóa đơn.
  - Route IPN mới (`/api/payment/vnpay/ipn`) là đường ghi nhận authoritative server-to-server; khách
    tắt trình duyệt vẫn được ghi nhận. Return URL chỉ còn vai trò UX; cả hai dùng chung
    `processVnpayCallback` nên tự nhiên idempotent.
  - Unique index DB `payments_vnpay_reference_key` (partial, method VNPAY) — chống replay ở tầng DB.
  - Xác minh số tiền khớp số tiền lúc tạo phiên; chỉ ghi khi hóa đơn ở trạng thái payable; ghi audit
    `payment.recorded`; fail-closed khi thiếu cấu hình secret.
- **Test**: phần idempotency/atomicity được cover bởi concurrency test C3; test end-to-end với chữ
  ký VNPay thật cần sandbox credentials — xem mục "việc còn lại".

### C3. `recordPayment` mất cập nhật khi hai thu ngân thu tiền đồng thời (lost update)
- **Trước**: khóa `SELECT ... FOR UPDATE` được lấy NHƯNG tính toán vẫn dùng snapshot đọc trước khóa
  — hai giao dịch đồng thời cùng cộng trên một `paidAmount` cũ, UPDATE sau ghi đè UPDATE trước.
  Sổ cái mất tiền.
- **Sau**: re-read bản ghi ngay sau khi khóa, validate lại trạng thái trên dữ liệu mới, tính toán
  trên snapshot đã khóa.
- **Test**: concurrency test chạy 2 payment 400k song song trên hóa đơn 1tr — khẳng định
  `paidAmount = 800k` và đúng 2 dòng payment.

## HIGH — đã sửa

### H1. Toàn bộ trang Tài chính chết vì raw SQL sai tên cột
- **Trước**: `reports-service.ts` dùng snake_case (`p.paid_at`, `total_amount`...) trong khi schema
  dùng camelCase quoted (`"paidAt"`, `"totalAmount"`). Mọi query throw — `/tai-chinh` trả 500 trong
  production. CI xanh vì không có test nào chạm service này.
- **Sau**: sửa toàn bộ identifier sang quoted camelCase; sửa luôn bucket timezone đúng chuẩn
  (`"paidAt" AT TIME ZONE 'UTC' AT TIME ZONE 'Asia/Ho_Chi_Minh'` — giá trị lưu là UTC naive).
- **Bằng chứng**: integration test `getFinancialSummary` chạy thật trên DB (tổng doanh thu, aging,
  payment methods); kiểm tra browser thật — `/tai-chinh` render nội dung, không error state,
  không JS error.

### H2. Job nhắc bảo dưỡng ghi sai entity và crash giữa chừng
- **Trước**: fallback `targetUserId = ownerCustomer.userId ?? ownerCustomer.id` — id của Customer
  nhét vào FK trỏ User → violation, job chết giữa fleet. Logic "AI" giả: cố định 20km/ngày, mốc
  5000km cho mọi xe, không dùng `nextDueMileageKm/nextDueDate` đã thu thập. N+1 query, không garageId.
- **Sau**: data-driven — nhắc theo `nextDueMileageKm`/`nextDueDate` thật do gara ghi khi bàn giao xe;
  tốc độ km/ngày ước lượng từ lịch sử odometer của chính xe đó (fallback 20km/ngày có ghi chú);
  chỉ tạo notification cho owner CÓ tài khoản portal (không bao giờ fallback sai entity); dedupe 1
  query + `createMany` 1 batch; luôn kèm `garageId`, type `MAINTENANCE_REMINDER`.
- **Test**: xe owner không có tài khoản → reminder sinh ra, không crash, không notification;
  xe owner có tài khoản → notification đúng userId + garageId.

### H3. Lập hóa đơn tính tiền hai lần qua các version báo giá
- **Trước**: query lấy cả quotation `SENT` (khách chưa quyết định) và KHÔNG loại version đã bị
  supersede — item approved ở v1 + item approved ở v2 cùng bị tính tiền. Over-billing trên luồng
  thương mại cốt lõi.
- **Sau**: chỉ lấy quotation `APPROVED/PARTIALLY_APPROVED` và `supersededById: null` (version hiện
  hành của mỗi lineage; báo giá bổ sung là lineage riêng vẫn được cộng đúng).
- **Test**: v1 approve item 500k → revise v2 approve item 700k → hóa đơn chỉ chứa item v2, tổng 700k.

### H4. Migration cuối drop toàn bộ trigram index tìm kiếm
- **Trước**: `20260828080858_sync_schema` drop mọi GIN trigram index → mọi ô search
  (khách/xe/lệnh/phụ tùng) sequential scan. Nguyên nhân gốc: Prisma không biểu diễn được
  `gin_trgm_ops` trong schema nên mọi `migrate dev` diff sẽ luôn muốn drop chúng.
- **Sau**: migration `20260829000000` tái tạo tất cả + thêm index FK còn thiếu
  (`repair_orders.customerId`, `invoices.customerId`, `appointments.customerId`,
  `inventory_transactions.workTaskId`, `maintenance_records.repairOrderId`) + index sort
  notification. **Cảnh báo vận hành đã ghi trong migration**: sau mỗi `migrate dev` phải kiểm tra
  diff không drop lại các index này.

## MEDIUM — đã sửa

- **M4**: `markNotificationReadFormAction` đòi permission `quotation:read` — sai bản chất. Nay mọi
  user đăng nhập đánh dấu đọc notification CỦA CHÍNH MÌNH (scope theo user id sẵn có).
- **M5**: route PDF báo giá render dữ liệu hardcode — nay tra cứu thật, scope `garageId` chống IDOR,
  404 khi không thấy.
- **M8**: magic-byte webp chỉ kiểm `RIFF` (trùng WAV/AVI) — nay kiểm thêm fourCC `WEBP` ở byte 8-11.
- **Dead code realtime**: `use-pusher.ts`/`pusher-server.ts` không có call site nào, thiết kế
  channel public không auth, và là nguồn 4 lint error duy nhất của repo — đã xóa cùng deps
  `pusher`/`pusher-js`. Khi cần realtime thật, thiết kế lại private-channel + auth endpoint.
- **Marketing integrity**: landing page bỏ claim bịa "50.000+ chủ xe / 4.9★ Google" → nội dung
  thật về sản phẩm.

## Bằng chứng kiểm chứng (sau sửa)

| Kiểm tra | Kết quả |
|---|---|
| `pnpm typecheck` | PASS (0 lỗi) |
| `pnpm lint` | PASS — **0 error** (trước: 4 error), còn 77 warning unused-vars |
| `pnpm vitest --project unit` | PASS — 16 files / 112 tests |
| `pnpm vitest --project integration` | PASS — 10 files / 54 tests (gồm 6 regression test mới) |
| `pnpm build` | PASS — 33 trang, route IPN mới trong build |
| Browser thật `/tai-chinh` | Render nội dung, không error state, không JS error |

## Việc còn lại (ghi nhận trung thực, chưa xử lý)

- Test end-to-end VNPay với chữ ký thật cần sandbox credentials (chưa có trong môi trường).
- M1/M2 defense-in-depth tenant scoping (hiện an toàn nhờ caller pre-check, chưa phải lỗ hổng hoạt động).
- M7 login throttle theo IP+email: chưa chống được IP rotation / lockout có chủ đích.
- Email verification chưa có trong vòng đời auth.
- Hydration mismatch nhỏ trên input (caret-color do base-ui/browser) — chưa ảnh hưởng chức năng.
- `docs/ARCHITECTURE.md` mô tả layout `src/modules/...` trong khi code thực tế `src/features/...`
  — cần cập nhật tài liệu.
- `updateAppointmentStatus` chưa scope garageId ở tầng data (M1, defense-in-depth).
- 77 warning lint unused-vars (đa số trong seed.ts và import thừa) — chưa dọn hết.
