import { expect, test, type Page } from "@playwright/test";

function requiredEnv(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is required for E2E tests.`);
  return value;
}

async function login(page: Page, emailEnv: string): Promise<void> {
  await page.goto("/dang-nhap");
  await page.getByLabel("Email").fill(requiredEnv(emailEnv));
  await page.getByLabel("Mật khẩu").fill(requiredEnv("E2E_STAFF_PASSWORD"));
  await page.getByRole("button", { name: "Đăng nhập" }).click();
  // The dashboard heading is the greeting, not the sidebar label "Tổng quan";
  // and the URL assertion alone does not guarantee the session cookie yet.
  await expect(page).toHaveURL("/bang-dieu-khien", { timeout: 20_000 });
  await expect(page.getByRole("heading", { name: /xin chào/i })).toBeVisible({ timeout: 15_000 });
}

test("manager logs in to dashboard", async ({ page }) => {
  await login(page, "E2E_MANAGER_EMAIL");
  await expect(page.getByText("Quản lý gara", { exact: true })).toBeVisible();
});

test("receptionist logs in to dashboard", async ({ page }) => {
  await login(page, "E2E_RECEPTIONIST_EMAIL");
  await expect(page.getByText("Lễ tân", { exact: true })).toBeVisible();
});

test("receptionist finds seeded customer and vehicle", async ({ page }) => {
  await login(page, "E2E_RECEPTIONIST_EMAIL");
  await page.getByRole("link", { name: "Khách hàng", exact: true }).click();
  await page.getByLabel("Tìm khách hàng").fill("Anh Nguyễn Minh Tuấn");
  await page.getByRole("button", { name: "Tìm" }).click();
  await page.getByRole("link", { name: "Anh Nguyễn Minh Tuấn", exact: true }).first().click();

  await expect(page.getByRole("heading", { name: /Nguyễn Minh Tuấn/ })).toBeVisible();
  await expect(page.getByText("0903111222", { exact: true })).toBeVisible();
  await expect(page.getByText("Xe đang sở hữu", { exact: true })).toBeVisible();
  await expect(page.getByRole("link", { name: "30G-123.45", exact: true })).toBeVisible();
});

test("receptionist finds seeded vehicle history", async ({ page }) => {
  await login(page, "E2E_RECEPTIONIST_EMAIL");
  await page.getByRole("link", { name: "Xe", exact: true }).click();
  await page.getByLabel("Tìm xe").fill("30G-123.45");
  await page.getByRole("button", { name: "Tìm" }).click();
  await page.getByRole("link", { name: "30G-123.45", exact: true }).click();

  // Seed data: the Vios is a Toyota Vios 1.5G CVT (2020) owned by Anh Nguyễn
  // Minh Tuấn — the invented strings this test originally asserted never existed.
  await expect(page.getByRole("heading", { name: "30G-123.45" })).toBeVisible();
  await expect(page.getByText(/Toyota Vios 1\.5G CVT/)).toBeVisible();
  await expect(page.getByRole("link", { name: /Nguyễn Minh Tuấn/ }).first()).toBeVisible();
  await expect(page.getByText(/Lịch Sử Ghi Nhận Số Km/i)).toBeVisible();
  await expect(page.getByText(/Timeline Sự Kiện/i)).toBeVisible();
});
