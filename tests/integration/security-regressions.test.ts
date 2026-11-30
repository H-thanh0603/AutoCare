/**
 * Regression tests for the security/correctness audit findings.
 * Each test names the audit finding it protects against.
 */

import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { registerCustomer } from "@/features/auth/service";
import { getFinancialSummary } from "@/features/finance/reports-service";
import { createInvoiceFromRepairOrder, recordPayment } from "@/features/invoices/service";
import { detectMediaKind } from "@/features/media/schema";
import { createQuotationRevision, decideQuotationItem, saveQuotationDraft, sendQuotation } from "@/features/quotations/service";
import { generateVehicleServiceReminders } from "@/features/vehicle-health/reminder-service";
import { prisma } from "@/lib/prisma";

const PREFIX = `test-sec-${Date.now()}`;

let garageId: string;
let actorUserId: string;
let customerUserId: string;
let customerId: string;
let vehicleId: string;
let repairOrderId: string;

beforeAll(async () => {
  const garage = await prisma.garage.create({ data: { name: `${PREFIX}-garage`, phone: "0900000000" } });
  garageId = garage.id;

  const [customerUser, actorUser] = await Promise.all([
    prisma.user.create({ data: { email: `${PREFIX}-cust@example.com`, passwordHash: "hash", name: "Cust" } }),
    prisma.user.create({ data: { email: `${PREFIX}-mgr@example.com`, passwordHash: "hash", name: "Mgr", role: "STAFF" } }),
  ]);
  customerUserId = customerUser.id;
  actorUserId = actorUser.id;
  await prisma.garageMember.create({ data: { garageId, userId: actorUserId, role: "GARAGE_MANAGER" } });

  const customer = await prisma.customer.create({
    data: { garageId, userId: customerUserId, name: "Cust", phone: `${PREFIX}-phone` },
  });
  customerId = customer.id;

  const vehicle = await prisma.vehicle.create({ data: { licensePlate: `51H-${Math.floor(Math.random() * 89999) + 10000}`, brand: "Honda", model: "Civic", currentKm: 9000 } });
  vehicleId = vehicle.id;
  await prisma.vehicleOwnership.create({ data: { vehicleId, customerId, isCurrent: true } });

  const order = await prisma.repairOrder.create({
    data: { garageId, code: `RO-SEC-${Date.now()}`, vehicleId, customerId, status: "INSPECTING" },
  });
  repairOrderId = order.id;
});

afterAll(async () => {
  await prisma.payment.deleteMany({ where: { garageId } });
  await prisma.invoiceItem.deleteMany({ where: { invoice: { garageId } } });
  await prisma.invoice.deleteMany({ where: { garageId } });
  await prisma.notification.deleteMany({ where: { garageId } });
  await prisma.workTask.deleteMany({ where: { garageId } });
  await prisma.quotationItem.deleteMany({ where: { quotation: { garageId } } });
  await prisma.quotation.deleteMany({ where: { garageId } });
  await prisma.repairOrder.deleteMany({ where: { garageId } });
  await prisma.vehicleOwnership.deleteMany({ where: { vehicleId } });
  await prisma.maintenanceRecord.deleteMany({ where: { vehicleId } });
  await prisma.vehicle.deleteMany({ where: { id: vehicleId } });
  await prisma.customer.deleteMany({ where: { garageId } });
  await prisma.garageMember.deleteMany({ where: { garageId } });
  await prisma.user.deleteMany({ where: { email: { contains: PREFIX } } });
  await prisma.repairOrderSequence.deleteMany({ where: { garageId } });
  await prisma.auditLog.deleteMany({ where: { garageId } });
  await prisma.garage.deleteMany({ where: { id: garageId } });
});

describe("C1 — registration must not auto-claim customer records by phone", () => {
  it("does not link records for an unverified phone number", async () => {
    // An unclaimed customer record exists at the garage with a victim's phone.
    const victimPhone = `victim-${Date.now()}`;
    const victimRecord = await prisma.customer.create({
      data: { garageId, name: "Victim", phone: victimPhone },
    });

    const result = await registerCustomer({
      name: "Attacker",
      email: `${PREFIX}-attacker@example.com`,
      phone: victimPhone,
      password: "Password1",
    });

    expect(result.linkedCustomerRecords).toBe(0);
    const stillUnclaimed = await prisma.customer.findUnique({ where: { id: victimRecord.id } });
    expect(stillUnclaimed?.userId).toBeNull();

    await prisma.customer.delete({ where: { id: victimRecord.id } });
    await prisma.user.delete({ where: { id: result.userId } });
  });
});

describe("C3 — concurrent recordPayment must not lose updates", () => {
  it("two concurrent payments both land in paidAmount", async () => {
    const invoice = await prisma.invoice.create({
      data: {
        garageId,
        code: `INV-CONC-${Date.now()}`,
        customerId,
        status: "ISSUED",
        subtotal: 1000000,
        totalAmount: 1000000,
        paidAmount: 0,
        issuedAt: new Date(),
      },
    });

    // Race two payments of 400k each; final paidAmount must be exactly 800k.
    const results = await Promise.allSettled([
      recordPayment({ garageId, invoiceId: invoice.id, amount: 400000, actorUserId }),
      recordPayment({ garageId, invoiceId: invoice.id, amount: 400000, actorUserId }),
    ]);

    const succeeded = results.filter((r) => r.status === "fulfilled").length;
    expect(succeeded).toBe(2);

    const after = await prisma.invoice.findUniqueOrThrow({ where: { id: invoice.id } });
    expect(after.paidAmount).toBe(800000);

    const payments = await prisma.payment.count({ where: { invoiceId: invoice.id } });
    expect(payments).toBe(2);
  });
});

describe("H3 — invoice sourcing must not double-count superseded quotations", () => {
  it("bills only items from the current quotation version", async () => {
    const q1 = await saveQuotationDraft(garageId, actorUserId, {
      repairOrderId,
      note: "v1",
      validUntil: null,
      items: [{ type: "SERVICE", description: "Item v1", quantity: 1, unitPrice: 500000, discountAmount: 0 }],
    });
    await sendQuotation(garageId, actorUserId, q1.id);
    const q1Items = await prisma.quotationItem.findMany({ where: { quotationId: q1.id } });
    await decideQuotationItem(customerUserId, q1Items[0].id, { status: "APPROVED", customerNote: null });

    const q1Full = await prisma.quotation.findUniqueOrThrow({ where: { id: q1.id } });
    const q2 = await createQuotationRevision(garageId, actorUserId, {
      quotationId: q1.id,
      version: q1Full.version,
      note: "v2",
      validUntil: null,
      items: [{ type: "SERVICE", description: "Item v2", quantity: 1, unitPrice: 700000, discountAmount: 0 }],
    });
    await sendQuotation(garageId, actorUserId, q2.id);
    const q2Items = await prisma.quotationItem.findMany({ where: { quotationId: q2.id } });
    await decideQuotationItem(customerUserId, q2Items[0].id, { status: "APPROVED", customerNote: null });

    const invoice = await createInvoiceFromRepairOrder({ garageId, repairOrderId, actorUserId });
    const items = await prisma.invoiceItem.findMany({ where: { invoiceId: invoice.id } });

    expect(items.map((i) => i.description)).toEqual(["Item v2"]);
    expect(invoice.totalAmount).toBe(700000);
  });
});

describe("H1 — financial summary SQL runs against the real schema", () => {
  it("aggregates without throwing and returns correct totals", async () => {
    const invoice = await prisma.invoice.create({
      data: {
        garageId,
        code: `INV-FIN-${Date.now()}`,
        customerId,
        status: "PARTIALLY_PAID",
        subtotal: 2000000,
        totalAmount: 2000000,
        paidAmount: 500000,
        issuedAt: new Date(),
      },
    });
    await prisma.payment.create({
      data: { garageId, invoiceId: invoice.id, type: "PAYMENT", method: "CASH", amount: 500000 },
    });

    const summary = await getFinancialSummary(garageId, "30d");

    expect(summary.totalRevenue).toBeGreaterThanOrEqual(500000);
    expect(summary.outstandingBalance).toBeGreaterThanOrEqual(1500000);
    expect(summary.revenueByPeriod.length).toBeGreaterThan(0);
    const todayRow = summary.revenueByPeriod[summary.revenueByPeriod.length - 1];
    expect(todayRow.collected).toBeGreaterThanOrEqual(500000);
    expect(summary.paymentMethods.some((m) => m.method === "CASH")).toBe(true);
  });
});

describe("H2 — reminder service is data-driven and never crashes on unlinked customers", () => {
  it("reminds from nextDueMileageKm, skips notification for owners without portal accounts", async () => {
    // Unlinked owner: no userId — the old code crashed the job on this case.
    const unlinkedCustomer = await prisma.customer.create({
      data: { garageId, name: "NoPortal", phone: `${PREFIX}-noportal` },
    });
    const v2 = await prisma.vehicle.create({ data: { licensePlate: `51H-${Math.floor(Math.random() * 89999) + 10000}`, brand: "Kia", model: "Morning", currentKm: 9800 } });
    await prisma.vehicleOwnership.create({ data: { vehicleId: v2.id, customerId: unlinkedCustomer.id, isCurrent: true } });
    await prisma.maintenanceRecord.create({
      data: {
        vehicleId: v2.id,
        garageId,
        title: "Bảo dưỡng 5k",
        performedAt: new Date(Date.now() - 30 * 86_400_000),
        mileageKm: 5000,
        nextDueMileageKm: 10000,
      },
    });

    // Linked owner gets a notification with garageId.
    await prisma.maintenanceRecord.create({
      data: {
        vehicleId,
        garageId,
        title: "Bảo dưỡng 5k",
        performedAt: new Date(Date.now() - 30 * 86_400_000),
        mileageKm: 5000,
        nextDueMileageKm: 9500,
      },
    });

    const result = await generateVehicleServiceReminders(garageId);

    expect(result.remindersCount).toBeGreaterThanOrEqual(2);
    const unlinked = result.reminders.find((r) => r.vehicleId === v2.id);
    expect(unlinked).toBeDefined();
    expect(unlinked?.hasPortalAccount).toBe(false);
    expect(unlinked?.dueMileageKm).toBe(10000);

    const linked = result.reminders.find((r) => r.vehicleId === vehicleId);
    expect(linked?.hasPortalAccount).toBe(true);
    expect(result.notificationsCreated).toBeGreaterThanOrEqual(1);

    const notif = await prisma.notification.findFirst({ where: { garageId, title: { contains: "bảo dưỡng" } } });
    expect(notif).not.toBeNull();
    expect(notif?.userId).toBe(customerUserId);

    await prisma.vehicleOwnership.deleteMany({ where: { vehicleId: v2.id } });
    await prisma.maintenanceRecord.deleteMany({ where: { vehicleId: v2.id } });
    await prisma.vehicle.delete({ where: { id: v2.id } });
    await prisma.customer.delete({ where: { id: unlinkedCustomer.id } });
  });
});

describe("M8 — webp magic bytes must verify the WEBP fourCC", () => {
  it("rejects a RIFF file that is not WebP (e.g. WAV) declared as webp", () => {
    // RIFF....WAVE — a WAV file, not a WebP image.
    const wav = new Uint8Array([0x52, 0x49, 0x46, 0x46, 0x24, 0, 0, 0, 0x57, 0x41, 0x56, 0x45]);
    expect(() => detectMediaKind("image/webp", wav)).toThrow();

    const webp = new Uint8Array([0x52, 0x49, 0x46, 0x46, 0x24, 0, 0, 0, 0x57, 0x45, 0x42, 0x50]);
    expect(detectMediaKind("image/webp", webp)).toBe("IMAGE");
  });
});

describe("invoice code generation self-heals when legacy data bypassed the sequence", () => {
  it("skips codes already taken by imported invoices", async () => {
    const legacyGarage = await prisma.garage.create({ data: { name: `${PREFIX}-legacy-garage`, phone: "0900000001" } });
    const legacyCustomer = await prisma.customer.create({
      data: { garageId: legacyGarage.id, userId: customerUserId, name: "Legacy", phone: `${PREFIX}-legacy-phone` },
    });
    const year = new Date().getFullYear();
    // Imported/seeded invoice occupying INV-<year>-0001 without advancing the counter.
    await prisma.invoice.create({
      data: {
        garageId: legacyGarage.id,
        code: `INV-${year}-0001`,
        customerId: legacyCustomer.id,
        status: "PAID",
        subtotal: 100000,
        totalAmount: 100000,
        paidAmount: 100000,
      },
    });

    const vehicle = await prisma.vehicle.create({ data: { licensePlate: `51L${Math.floor(Math.random() * 899999) + 100000}`, brand: "Honda", model: "City" } });
    await prisma.vehicleOwnership.create({ data: { vehicleId: vehicle.id, customerId: legacyCustomer.id, isCurrent: true } });
    const order = await prisma.repairOrder.create({
      data: { garageId: legacyGarage.id, code: `RO-LEG-${Date.now()}`, vehicleId: vehicle.id, customerId: legacyCustomer.id, status: "INSPECTING" },
    });
    const q = await saveQuotationDraft(legacyGarage.id, actorUserId, {
      repairOrderId: order.id,
      note: null,
      validUntil: null,
      items: [{ type: "SERVICE", description: "Legacy item", quantity: 1, unitPrice: 300000, discountAmount: 0 }],
    });
    await sendQuotation(legacyGarage.id, actorUserId, q.id);
    const qItems = await prisma.quotationItem.findMany({ where: { quotationId: q.id } });
    await decideQuotationItem(customerUserId, qItems[0].id, { status: "APPROVED", customerNote: null });

    const invoice = await createInvoiceFromRepairOrder({ garageId: legacyGarage.id, repairOrderId: order.id, actorUserId });

    expect(invoice.code).toBe(`INV-${year}-0002`);

    await prisma.notification.deleteMany({ where: { garageId: legacyGarage.id } });
    await prisma.invoiceItem.deleteMany({ where: { invoice: { garageId: legacyGarage.id } } });
    await prisma.invoice.deleteMany({ where: { garageId: legacyGarage.id } });
    await prisma.quotationItem.deleteMany({ where: { quotation: { garageId: legacyGarage.id } } });
    await prisma.quotation.deleteMany({ where: { garageId: legacyGarage.id } });
    await prisma.workTask.deleteMany({ where: { garageId: legacyGarage.id } });
    await prisma.repairOrder.deleteMany({ where: { garageId: legacyGarage.id } });
    await prisma.vehicleOwnership.deleteMany({ where: { customerId: legacyCustomer.id } });
    await prisma.vehicle.delete({ where: { id: vehicle.id } });
    await prisma.customer.delete({ where: { id: legacyCustomer.id } });
    await prisma.repairOrderSequence.deleteMany({ where: { garageId: legacyGarage.id } });
    await prisma.garage.delete({ where: { id: legacyGarage.id } });
  });
});
