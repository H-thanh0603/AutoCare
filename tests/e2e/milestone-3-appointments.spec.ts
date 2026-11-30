import { execFileSync } from "node:child_process";
import { expect, test, type Page } from "@playwright/test";

const E2E_SERVICE_REQUEST = "E2E M3 booking binding";

// Slots must align to the garage grid: Mon-Sat open 07:30 with 60-minute
// slots, so 08:30 is the first aligned morning slot. Sunday uses a different
// grid, so skip to Monday. Booking for tomorrow keeps the slot in the future.
function bookingDay(): Date {
  const date = new Date();
  date.setDate(date.getDate() + 1);
  if (date.getDay() === 0) date.setDate(date.getDate() + 1);
  return date;
}

// The hour rotates per run: leftover bookings from earlier runs stay open
// forever, and a fixed slot would collide with them via the overlap exclusion.
function slotFor(date: Date): string {
  const hour = 9 + (Math.floor(Date.now() / 1000) % 7);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}T${String(hour).padStart(2, "0")}:30`;
}

function requiredEnv(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is required for M3 E2E.`);
  return value;
}

async function login(
  page: Page,
  emailEnv: string,
  passwordEnv: string,
  expectedPath: "/tai-khoan" | "/bang-dieu-khien",
): Promise<void> {
  await page.goto("/dang-nhap");
  await page.getByLabel("Email").fill(requiredEnv(emailEnv));
  await page.getByLabel("Mật khẩu").fill(requiredEnv(passwordEnv));
  await page.getByRole("button", { name: "Đăng nhập" }).click();
  await expect(page).toHaveURL(new RegExp(`${expectedPath}$`));
}

test("customer books an appointment and receptionist sees it", async ({ browser }) => {
  // The portal booking rate limit (20/hour, Redis-backed) accumulates across
  // runs — reset it as part of test isolation.
  const { default: Redis } = await import("ioredis");
  if (process.env.REDIS_URL) {
    const redis = new Redis(process.env.REDIS_URL, { maxRetriesPerRequest: 1 });
    let cursor = "0";
    do {
      const [next, keys] = await redis.scan(cursor, "MATCH", "ratelimit:*", "COUNT", 100);
      cursor = next;
      if (keys.length > 0) await redis.del(...keys);
    } while (cursor !== "0");
    redis.disconnect();
  }

  const customer = await browser.newPage();
  await login(customer, "E2E_CUSTOMER_EMAIL", "E2E_CUSTOMER_PASSWORD", "/tai-khoan");

  // A fresh vehicle per run is the only reliable isolation: leftover vehicles
  // from other specs accumulate open appointments at arbitrary times, and the
  // overlap exclusion (correctly) refuses to double-book them.
  const runSuffix = String(Date.now()).slice(-6);
  const plate = `30Z${runSuffix}`;
  const vin = `VN${Date.now()}`.slice(0, 17);
  await customer.goto("/tai-khoan/xe/moi");
  await expect(customer.getByRole("heading", { name: /thêm xe|đăng ký xe/i })).toBeVisible({ timeout: 10_000 });
  await customer.getByLabel(/garage/i).selectOption({ label: "Gara Ô Tô AutoCare Long Biên" });
  await customer.getByLabel(/biển số/i).fill(plate);
  await customer.getByLabel(/VIN/i).fill(vin);
  await customer.getByLabel(/hãng/i).fill("Toyota");
  await customer.getByLabel(/model/i).fill("Vios");
  await customer.getByLabel(/năm sản xuất/i).fill("2023");
  await customer.getByLabel(/màu/i).fill("Trắng");
  await customer.getByLabel(/số km hiện tại/i).fill("1000");
  await customer.getByRole("button", { name: /lưu|tạo|thêm/i }).click();
  await expect(customer.getByText(/thành công|đã thêm/i)).toBeVisible({ timeout: 15_000 });

  await customer.goto("/tai-khoan/lich-hen/moi");
  await expect(customer.getByRole("heading", { name: /đặt lịch hẹn/i })).toBeVisible();
  const day = bookingDay();
  await customer.getByLabel(/xe|phương tiện/i).first().selectOption({ label: plate });
  await customer.getByLabel("Thời gian hẹn").fill(slotFor(day));
  await customer.getByLabel("Nhu cầu sửa chữa").fill(E2E_SERVICE_REQUEST);
  await customer.getByRole("button", { name: "Đặt lịch" }).click();
  // Wait for the booking to commit — success redirects to the appointment
  // detail page. Without this the receptionist check races the server action.
  await expect(customer).toHaveURL(/\/tai-khoan\/lich-hen\/[0-9a-f-]+$/, { timeout: 15_000 });

  const receptionist = await browser.newPage();
  await login(receptionist, "E2E_RECEPTIONIST_EMAIL", "E2E_STAFF_PASSWORD", "/bang-dieu-khien");
  await receptionist.goto("/lich-hen");
  // The appointments page is a day view defaulting to today; the booking is
  // for tomorrow, so page forward. Repeated runs leave same-text bookings
  // behind, hence .first().
  const daysAhead = Math.round((new Date(day.toDateString()).getTime() - new Date(new Date().toDateString()).getTime()) / 86_400_000);
  for (let i = 0; i < daysAhead; i += 1) {
    await receptionist.getByRole("button", { name: /ngày sau/i }).click();
  }
  await expect(receptionist.getByText(E2E_SERVICE_REQUEST, { exact: true }).first()).toBeVisible({ timeout: 15_000 });

  // Test hygiene: the booking stays open otherwise and blocks later runs.
  // Runs as its own tsx process — the spec cannot import app modules directly.
  execFileSync(process.execPath, ["--import", "tsx", "tests/e2e/milestone-3-cleanup.ts", E2E_SERVICE_REQUEST, plate], {
    env: { ...process.env },
    stdio: "pipe",
  });
});
