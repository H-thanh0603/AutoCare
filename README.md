# AutoCare

> Hệ thống quản lý garage ô tô kết hợp **hồ sơ sức khỏe điện tử** theo suốt vòng đời xe.

AutoCare giúp vận hành garage (tiếp nhận, kiểm tra, báo giá, sửa chữa, kho, hóa đơn, bàn giao) đồng thời lưu giữ lịch sử bảo dưỡng, sửa chữa, phụ tùng và chủ sở hữu của mỗi chiếc xe — độc lập với việc xe có đổi chủ hay không.

MVP phục vụ **một garage**, nhưng dữ liệu và phân quyền được thiết kế sẵn sàng cho mô hình SaaS đa garage trong tương lai.

---

## Tính năng chính

- **6 vai trò với phân quyền (RBAC):** Khách hàng, Lễ tân, Kỹ thuật viên, Thu ngân, Quản lý garage, Quản trị viên nền tảng.
- **Quy trình nghiệp vụ end-to-end:** Đặt lịch → Xác nhận → Tiếp nhận → Kiểm tra → Báo giá → Khách duyệt từng hạng mục → Tạo công việc → Xuất kho → Nghiệm thu → Hóa đơn → Thanh toán → Bàn giao → Cập nhật hồ sơ xe.
- **Hồ sơ sức khỏe xe:** Timeline hợp nhất mọi sự kiện (bảo dưỡng, sửa chữa, thay phụ tùng, tai nạn, cứu hộ, đăng kiểm, chuyển chủ...), mỗi bản ghi có nguồn rõ ràng (`VERIFIED_GARAGE_RECORD`, `OWNER_PROVIDED_RECORD`, `IMPORTED_RECORD`).
- **Hai khu vực giao diện (bằng tiếng Việt):**
  - **Cổng khách hàng** (`/dang-nhap`, `/dich-vu`, `/so-suc-khoe`, `/tai-khoan`): quản lý xe, đặt lịch, duyệt báo giá, theo dõi tiến độ, xem hóa đơn, chia sẻ hồ sơ xe.
  - **Bảng điều khiển garage** (`/bang-dieu-khien`, `/khach-hang`, `/xe`, `/lich-hen`, `/lenh-sua-chua`, `/bao-gia`, `/cong-viec`, `/kho`, `/hoa-don`, `/tai-chinh`, `/cai-dat`): vận hành toàn bộ quy trình.
- **Quản lý kho** với giao dịch xuất/nhập/điều chỉnh và cảnh báo tồn kho thấp.
- **Hóa đơn PDF** (hóa đơn GTGT, chuẩn TT 78) và **xác thực OTP** khi liên kết hồ sơ khách qua số điện thoại.

---

## Công nghệ

| Hạng mục | Công nghệ |
|----------|-----------|
| Framework | Next.js 16 (App Router) + React 19 |
| Ngôn ngữ | TypeScript (strict mode) |
| Cơ sở dữ liệu | PostgreSQL 16 + Prisma 7 ORM |
| Xác thực | Auth.js (NextAuth) v5 — credentials + bcrypt |
| UI | Tailwind CSS v4 + shadcn/ui + Lucide Icons |
| Form & validation | React Hook Form + Zod v4 |
| PDF | `@react-pdf/renderer` |
| Email | Resend + React Email |
| Realtime | Pusher |
| Background jobs | BullMQ + Redis |
| Lưu trữ file | AWS S3 (adapter local trong dev) |
| Test | Vitest (unit/integration) + Playwright (E2E) |
| Package manager | pnpm |

Kiến trúc chi tiết: xem [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md). Quy trình nghiệp vụ: xem [`docs/WORKFLOWS.md`](docs/WORKFLOWS.md).

---

## Yêu cầu

- Node.js 20+
- pnpm
- Docker (để chạy PostgreSQL và Redis dev)
- PostgreSQL 16 (nếu không dùng Docker)

---

## Cài đặt & chạy local

### 1. Cài đặt dependencies

```bash
pnpm install
```

### 2. Chuẩn bị biến môi trường

Sao chép file mẫu và điền giá trị thật:

```bash
cp .env.example .env
```

Các biến quan trọng (xem `.env.example` để biết đầy đủ):

```
DATABASE_URL="postgresql://autocare:autocare@localhost:5432/autocare_dev"
AUTH_SECRET=""          # sinh bằng: openssl rand -base64 32
AUTH_URL="http://localhost:3000"
```

Tùy chọn (không bắt buộc cho dev cơ bản):
- `REDIS_URL` — rate-limit phân tán và BullMQ worker.
- `AWS_*` — lưu trữ file trên S3 thay vì local.
- `NEXT_PUBLIC_ENABLE_DEMO_ACCOUNTS="1"` + `NEXT_PUBLIC_DEMO_PASSWORD` — hiển thị bảng đăng nhập nhanh tài khoản demo trên trang login (chỉ dev).

### 3. Khởi động cơ sở dữ liệu

```bash
pnpm db:up          # docker compose up -d (PostgreSQL + Redis)
```

### 4. Tạo schema và nạp dữ liệu mẫu

```bash
pnpm db:migrate     # áp dụng migration, tạo schema
pnpm db:seed        # nạp dữ liệu demo (chỉ dev)
```

> ⚠️ **Tuyệt đối không chạy `pnpm db:seed` trên production.** Seed xóa toàn bộ dữ liệu và tạo tài khoản với mật khẩu công khai. Script tự từ chối chạy khi `NODE_ENV=production` trừ khi đặt `ALLOW_DEMO_SEED="1"`.

### 5. Chạy ứng dụng

```bash
pnpm dev            # http://localhost:3000
```

Nếu dùng worker (email/bullmq), chạy thêm terminal:

```bash
pnpm workers:dev
```

---

## Tài khoản demo (sau khi chạy `pnpm db:seed`)

Mật khẩu chung mặc định: `AutoCare@2026` (đổi bằng `DEMO_PASSWORD` trong `.env`).

| Vai trò | Email | Ghi chú |
|---------|-------|---------|
| Quản lý garage | `quanly@garathanhdat.vn` | Toàn quyền garage |
| Lễ tân | `letan@garathanhdat.vn` | Lịch hẹn, tiếp nhận |
| Kỹ thuật viên | `kythuat1@garathanhdat.vn` / `kythuat2@garathanhdat.vn` | Công việc, kiểm tra |
| Thu ngân | `thungan@garathanhdat.vn` | Hóa đơn, thanh toán |
| Quản trị viên nền tảng | `admin@autocare.vn` | Không có UI hoàn chỉnh trong MVP |
| Khách hàng | `khach1@gmail.com`, `khach2@gmail.com`, `khach3@gmail.com` | Cổng khách hàng |

---

## Các lệnh phổ biến

| Lệnh | Mô tả |
|------|-------|
| `pnpm dev` | Chạy dev server |
| `pnpm build` / `pnpm start` | Build & chạy production |
| `pnpm lint` | Lint (ESLint) |
| `pnpm typecheck` | Kiểm tra kiểu (tsc) |
| `pnpm test` | Unit test (Vitest) |
| `pnpm test:integration` | Integration test |
| `pnpm test:e2e` | E2E test (Playwright) |
| `pnpm db:migrate` | Tạo/áp dụng migration |
| `pnpm db:seed` | Nạp dữ liệu mẫu (dev) |
| `pnpm db:reset` | Reset DB + seed lại |
| `pnpm workers:dev` | Chạy background worker |

---

## Test

- **Unit:** `tests/unit/` — logic thuần (`domain.ts`, `money.ts`, state machine, RBAC...).
- **Integration:** `tests/integration/` — chạy trên PostgreSQL thật qua Prisma (cách ly tenant, luồng appointment→repair order, payment→invoice...).
- **E2E:** `tests/e2e/` — Playwright mô phỏng toàn bộ vòng đời sửa chữa 16 bước.

E2E cần biến môi trường local (không commit): `E2E_MANAGER_EMAIL`, `E2E_RECEPTIONIST_EMAIL`, `E2E_STAFF_PASSWORD` (và `E2E_CUSTOMER_EMAIL`/`E2E_CUSTOMER_PASSWORD` nếu có). DB local phải đã chạy và có dữ liệu seed.

Chiến lược test: xem [`docs/TESTING.md`](docs/TESTING.md).

---

## Cấu trúc thư mục

```
src/
  app/                 # App Router (route, layout, gọi service)
    (auth)/            # Đăng nhập chung
    portal/            # Cổng khách hàng (role CUSTOMER)
    dashboard/         # Bảng điều khiển garage (role nhân sự)
    api/               # Route Handlers (webhook, upload...)
  features/            # 15 module nghiệp vụ theo domain
  lib/                 # Hạ tầng chung (prisma, auth, rbac, money, errors...)
  components/          # UI chung (shadcn/ui)
prisma/
  schema.prisma        # Schema DB
  migrations/          # Migration
  seed.ts              # Dữ liệu demo
tests/
  unit/ integration/ e2e/
docs/                  # Tài liệu kỹ thuật & tiến độ
```

---

## Triển khai production

- **HTTPS bắt buộc** — cookie session chỉ set `Secure` qua HTTPS.
- Dùng `prisma migrate deploy` (không dùng `migrate dev`).
- **Không chạy `db:seed` ở production.**
- Đổi `FILE_STORAGE_DRIVER` sang adapter S3-compatible/Supabase/Cloudinary khi lên production.
- Secret (`DATABASE_URL`, `AUTH_SECRET`, storage credentials) cấu hình qua biến môi trường của nền tảng hosting, không lưu trong repo.
- Build: `pnpm build` rồi `pnpm start`, hoặc deploy serverless (Vercel).

Chi tiết: xem [`docs/DEPLOYMENT.md`](docs/DEPLOYMENT.md).

---

## Lộ trình phát triển

Các tính năng đang được lên kế hoạch (xem [`PLAN.md`](PLAN.md)):
1. **Hóa đơn điện tử PDF (TT 78)** — xuất PDF hóa đơn GTGT chuẩn, chuyển số tiền thành chữ tiếng Việt.
2. **PWA + Offline** — manifest, service worker, responsive mobile, installable.
3. **Dashboard tài chính đầy đủ** — biểu đồ doanh thu, phân bổ thanh toán, báo cáo công nợ quá hạn, top dịch vụ.

---

## Tài liệu

- [`docs/PRODUCT.md`](docs/PRODUCT.md) — tổng quan sản phẩm
- [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) — kiến trúc hệ thống
- [`docs/WORKFLOWS.md`](docs/WORKFLOWS.md) — state machine nghiệp vụ
- [`docs/RBAC.md`](docs/RBAC.md) — phân quyền
- [`docs/DATABASE.md`](docs/DATABASE.md) — mô hình dữ liệu
- [`docs/SECURITY.md`](docs/SECURITY.md) — bảo mật
- [`docs/DEPLOYMENT.md`](docs/DEPLOYMENT.md) — triển khai
- [`docs/TESTING.md`](docs/TESTING.md) — chiến lược test
- [`docs/DECISIONS.md`](docs/DECISIONS.md) — các quyết định thiết kế

---

## Tiến độ

Dự án đã hoàn thành 10 cột mốc (Milestone 0-9) — MVP sẵn sàng vận hành trọn vẹn một garage. Đang trong giai đoạn ổn định và tăng cường bảo mật (xem các branch `fix/*`).
