/**
 * Full 16-step lifecycle E2E test.
 *
 * Covers the entire repair workflow from vehicle setup to health-record sync.
 * Uses a DB fixture (full-lifecycle-fixture.ts) for setup/cleanup.
 *
 * Steps mapped to TESTING.md §4:
 *  1. Customer login
 *  2. Add vehicle           (UI)
 *  3. Book appointment       (UI)
 *  4. Receptionist confirms  (UI)
 *  5-9. Fixture creates repair order + quotation + work tasks
 * 10. Technician completes work  (UI)
 * 11. Inventory updated         (assert)
 * 12. Cashier creates invoice   (UI)
 * 13. Record payment            (UI)
 * 14. Quality check             (UI)
 * 15. Deliver vehicle           (UI)
 * 16. Health record synced      (assert)
 */

import { execFileSync } from "node:child_process";
import { expect, test, type Page } from "@playwright/test";

/* ------------------------------------------------------------------ */
/*  Helpers                                                           */
/* ------------------------------------------------------------------ */

function requiredEnv(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is required for full-lifecycle E2E.`);
  return value;
}

function fixture(...args: string[]): { repairOrderId?: string; vehicleId?: string } {
  const output = execFileSync(
    process.execPath,
    ["--import", "tsx", "tests/e2e/full-lifecycle-fixture.ts", ...args],
    { cwd: process.cwd(), encoding: "utf8", timeout: 30_000 },
  );
  return JSON.parse(output) as { repairOrderId?: string; vehicleId?: string };
}

async function login(page: Page, email: string, password: string): Promise<void> {
  await page.goto("/dang-nhap");
  await page.waitForLoadState("networkidle");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Mật khẩu").fill(password);
  await page.getByRole("button", { name: "Đăng nhập" }).click();
  // networkidle is not enough: the session cookie is only set when the login
  // server action finishes, and a quiet moment can fire before the client-side
  // navigation. Waiting for the URL to leave /dang-nhap guarantees the cookie
  // exists before any subsequent navigation.
  await page.waitForURL((url) => !url.pathname.startsWith("/dang-nhap"), { timeout: 20_000 });
  await page.waitForLoadState("networkidle");
}

async function safeClick(page: Page, locator: ReturnType<Page["getByRole"]>, timeout = 10_000) {
  await locator.first().waitFor({ state: "visible", timeout });
  await locator.first().click();
  await page.waitForLoadState("networkidle");
}

/* ------------------------------------------------------------------ */
/*  Test                                                              */
/* ------------------------------------------------------------------ */

test.describe("Full 16-step lifecycle", () => {
  test("complete repair workflow", async ({ browser }) => {
    test.setTimeout(360_000);

    const CUSTOMER_EMAIL = requiredEnv("E2E_CUSTOMER_EMAIL");
    const CUSTOMER_PASSWORD = requiredEnv("E2E_CUSTOMER_PASSWORD");
    const RECEPTIONIST_EMAIL = requiredEnv("E2E_RECEPTIONIST_EMAIL");
    const STAFF_PASSWORD = requiredEnv("E2E_STAFF_PASSWORD");

    const setup = fixture("setup", CUSTOMER_EMAIL);
    const repairOrderId = setup.repairOrderId;
    const vehicleId = setup.vehicleId;
    if (!repairOrderId || !vehicleId) throw new Error("Fixture failed to create repair order.");

    let plate = "";
    let customerPage: Page | undefined;
    let receptionist: Page | undefined;
    let technician: Page | undefined;
    let cashier: Page | undefined;

    try {
      /* ============================================================= */
      /* STEP 1: Customer logs in                                      */
      /* ============================================================= */
      customerPage = await browser.newPage();
      await login(customerPage, CUSTOMER_EMAIL, CUSTOMER_PASSWORD);
      await expect(customerPage).toHaveURL(/\/tai-khoan/, { timeout: 15_000 });

      /* ============================================================= */
      /* STEP 2: Customer adds a new vehicle                           */
      /* ============================================================= */
      await customerPage.goto("/tai-khoan/xe/moi");
      await customerPage.waitForLoadState("networkidle");
      await expect(customerPage.getByRole("heading", { name: /thêm xe|đăng ký xe/i })).toBeVisible({ timeout: 10_000 });

      const runSuffix = String(Date.now()).slice(-6);
      plate = `30Z${runSuffix}`;
      const vin = `VN${Date.now()}`.slice(0, 17);
      await customerPage.getByLabel(/garage/i).selectOption({ label: "Gara Ô Tô AutoCare Long Biên" });
      await customerPage.getByLabel(/biển số/i).fill(plate);
      await customerPage.getByLabel(/VIN/i).fill(vin);
      await customerPage.getByLabel(/hãng/i).fill("Toyota");
      await customerPage.getByLabel(/model/i).fill("Camry 2.5Q");
      await customerPage.getByLabel(/năm sản xuất/i).fill("2024");
      await customerPage.getByLabel(/màu/i).fill("Đen");
      await customerPage.getByLabel(/số km hiện tại/i).fill("5000");
      await safeClick(customerPage, customerPage.getByRole("button", { name: /lưu|tạo|thêm/i }));
      await expect(customerPage.getByText(/thành công|đã thêm/i)).toBeVisible({ timeout: 15_000 });

      /* ============================================================= */
      /* STEP 3: Customer books an appointment                         */
      /* ============================================================= */
      // Slots must align to the garage grid: Mon-Sat open 07:30 with 60-minute
      // slots, so 08:30 is the first aligned morning slot. Sunday opens 08:00
      // with a different grid — skip to Monday to keep one valid time.
      const bookingDay = new Date();
      bookingDay.setDate(bookingDay.getDate() + 1);
      if (bookingDay.getDay() === 0) bookingDay.setDate(bookingDay.getDate() + 1);
      const slot = `${bookingDay.getFullYear()}-${String(bookingDay.getMonth() + 1).padStart(2, "0")}-${String(bookingDay.getDate()).padStart(2, "0")}T08:30`;

      await customerPage.goto("/tai-khoan/lich-hen/moi");
      await customerPage.waitForLoadState("networkidle");
      await expect(customerPage.getByRole("heading", { name: /đặt lịch hẹn/i })).toBeVisible({ timeout: 10_000 });

      // Select vehicle — try multiple selector strategies
      const vehicleSelect = customerPage.getByLabel(/xe|phương tiện/i).first();
      if (await vehicleSelect.isVisible({ timeout: 3_000 }).catch(() => false)) {
        await vehicleSelect.selectOption({ label: plate });
      }

      await customerPage.getByLabel(/thời gian hẹn/i).fill(slot);
      const serviceRequest = `Bảo dưỡng định kỳ 10.000 km — E2E ${runSuffix}`;
      await customerPage.getByLabel(/nhu cầu|lý do/i).fill(serviceRequest);
      await safeClick(customerPage, customerPage.getByRole("button", { name: /đặt lịch/i }));
      await expect(customerPage.getByText(/thành công|đã đặt/i)).toBeVisible({ timeout: 15_000 });

      /* ============================================================= */
      /* STEP 4: Receptionist confirms appointment                     */
      /* ============================================================= */
      receptionist = await browser.newPage();
      await login(receptionist, RECEPTIONIST_EMAIL, STAFF_PASSWORD);
      await expect(receptionist).toHaveURL(/\/bang-dieu-khien/, { timeout: 15_000 });

      await receptionist.goto("/lich-hen");
      await receptionist.waitForLoadState("networkidle");
      // The appointments page is a day view defaulting to today; the booking is
      // for a later date, so page forward with "Ngày sau" until it is shown.
      const dayStart = new Date();
      dayStart.setHours(0, 0, 0, 0);
      const daysAhead = Math.round((bookingDay.getTime() - dayStart.getTime()) / 86_400_000);
      for (let i = 0; i < daysAhead; i++) {
        await safeClick(receptionist, receptionist.getByRole("button", { name: /ngày sau/i }));
      }
      await expect(receptionist.getByText(serviceRequest)).toBeVisible({ timeout: 15_000 });
      await safeClick(receptionist, receptionist.getByRole("button", { name: /xác nhận/i }));
      // Toast or status change confirms success
      await expect(receptionist.getByText(/đã xác nhận/i).first()).toBeVisible({ timeout: 15_000 });

      /* ============================================================= */
      /* STEPS 5-9: Fixture-created data                               */
      /* ============================================================= */

      /* ============================================================= */
      /* STEP 10: Technician completes work tasks                      */
      /* ============================================================= */
      technician = await browser.newPage();
      await login(technician, requiredEnv("E2E_TECHNICIAN_EMAIL"), STAFF_PASSWORD);
      await expect(technician).toHaveURL(/\/bang-dieu-khien/, { timeout: 15_000 });

      await technician.goto(`/lenh-sua-chua/${repairOrderId}`);
      await technician.waitForLoadState("networkidle");
      await expect(technician.getByText("E2E Test Service")).toBeVisible({ timeout: 15_000 });

      // Start each NOT_STARTED task
      for (let attempt = 0; attempt < 5; attempt++) {
        const startBtn = technician.getByRole("button", { name: "Bắt đầu", exact: true });
        const count = await startBtn.count().catch(() => 0);
        if (count === 0) break;
        await startBtn.first().click();
        await technician.waitForTimeout(1_500);
      }

      // Complete each IN_PROGRESS task
      for (let attempt = 0; attempt < 5; attempt++) {
        const completeBtn = technician.getByRole("button", { name: "Hoàn tất", exact: true });
        const count = await completeBtn.count().catch(() => 0);
        if (count === 0) break;
        await completeBtn.first().click();
        await technician.waitForTimeout(1_500);
      }

      // Auto-transition to QUALITY_CHECK when all tasks done
      await expect(technician.getByText(/kiểm tra chất lượng/i).first()).toBeVisible({ timeout: 15_000 });

      /* ============================================================= */
      /* STEP 11: Assert inventory updated                             */
      /* ============================================================= */
      await expect(technician.getByText("E2E Test Part")).toBeVisible();

      /* ============================================================= */
      /* STEP 12: Cashier creates invoice                              */
      /* ============================================================= */
      cashier = await browser.newPage();
      await login(cashier, requiredEnv("E2E_CASHIER_EMAIL"), STAFF_PASSWORD);
      await expect(cashier).toHaveURL(/\/bang-dieu-khien/, { timeout: 15_000 });

      await cashier.goto(`/lenh-sua-chua/${repairOrderId}`);
      await cashier.waitForLoadState("networkidle");
      await expect(cashier.getByText(/kiểm tra chất lượng/i).first()).toBeVisible({ timeout: 15_000 });

      await safeClick(cashier, cashier.getByRole("button", { name: /tạo hóa đơn/i }));
      await expect(cashier.getByText(/đã tạo hóa đơn|DRAFT/i)).toBeVisible({ timeout: 15_000 });

      /* ============================================================= */
      /* STEP 13: Record payment — a DRAFT invoice is not a financial   */
      /* document, it must be issued before any payment is accepted.    */
      /* ============================================================= */
      await safeClick(cashier, cashier.getByRole("button", { name: "Phát hành", exact: true }));
      await expect(cashier.getByText(/đã phát hành/i)).toBeVisible({ timeout: 15_000 });
      // The payment control is two-step: "Ghi nhận thanh toán" opens the inline
      // amount form, which is then confirmed with "Xác nhận".
      await safeClick(cashier, cashier.getByRole("button", { name: /ghi nhận thanh toán/i }));
      await cashier.getByPlaceholder(/tối đa/i).fill("850000");
      await safeClick(cashier, cashier.getByRole("button", { name: "Xác nhận", exact: true }));
      await expect(cashier.getByText(/đã ghi nhận/i)).toBeVisible({ timeout: 15_000 });

      /* ============================================================= */
      /* STEP 14: Quality check — pass                                 */
      /* quality-check:write is a manager-only permission, so the      */
      /* cashier cannot perform this step by design.                   */
      /* ============================================================= */
      const manager = await browser.newPage();
      await login(manager, requiredEnv("E2E_MANAGER_EMAIL"), STAFF_PASSWORD);
      await manager.goto(`/lenh-sua-chua/${repairOrderId}`);
      await manager.waitForLoadState("networkidle");
      await safeClick(manager, manager.getByRole("button", { name: /nghiệm thu đạt/i }));
      await expect(manager.getByText(/sẵn sàng giao xe/i)).toBeVisible({ timeout: 15_000 });
      await manager.close();
      await cashier.reload();
      await cashier.waitForLoadState("networkidle");

      /* ============================================================= */
      /* STEP 15: Deliver vehicle                                      */
      /* ============================================================= */
      await safeClick(cashier, cashier.getByRole("button", { name: /bàn giao xe/i }));
      await expect(cashier.getByText(/đã bàn giao|COMPLETED/i)).toBeVisible({ timeout: 15_000 });

      /* ============================================================= */
      /* STEP 16: Health record synced — the delivery writes a          */
      /* maintenance record + timeline event; verify on the customer's  */
      /* own vehicle health page, which is the feature's whole point.   */
      /* ============================================================= */
      await customerPage.goto(`/tai-khoan/xe/${vehicleId}`);
      await customerPage.waitForLoadState("networkidle");
      await expect(customerPage.getByText(/sửa chữa đợt/i).first()).toBeVisible({ timeout: 15_000 });

    } finally {
      try { fixture("cleanup", repairOrderId, plate); } catch { /* best effort */ }
      await customerPage?.close().catch(() => {});
      await receptionist?.close().catch(() => {});
      await technician?.close().catch(() => {});
      await cashier?.close().catch(() => {});
    }
  });
});
