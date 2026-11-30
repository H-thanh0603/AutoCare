/**
 * Customer self-service vehicle registration.
 *
 * A portal user adding their own vehicle needs a garage-side Customer row to
 * own it. That row is either the one already linked to their account in the
 * chosen garage, or a fresh one created from their profile. Existing UNLINKED
 * rows with the same phone are never adopted here: the phone on a portal
 * account is not proof of ownership (registration does not verify it), so
 * linking must keep going through the OTP claim flow.
 */

import { prisma } from "@/lib/prisma";
import { BusinessRuleError } from "@/lib/errors";
import type { VehicleInput } from "@/features/vehicles/schema";
import { createGarageVehicle } from "@/features/vehicles/service";

export interface PortalVehicleRegistration extends VehicleInput {
  garageId: string;
  currentKm: number | null;
}

export async function registerPortalVehicle(
  userId: string,
  input: PortalVehicleRegistration,
): Promise<{ id: string }> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { name: true, phone: true, email: true },
  });
  if (!user) throw new BusinessRuleError("Tài khoản không tồn tại.");
  if (!user.phone) {
    throw new BusinessRuleError("Vui lòng cập nhật số điện thoại trong hồ sơ trước khi thêm xe.");
  }

  const garage = await prisma.garage.findFirst({
    where: { id: input.garageId },
    select: { id: true },
  });
  if (!garage) throw new BusinessRuleError("Garage không tồn tại hoặc đã ngừng hoạt động.");

  let customer = await prisma.customer.findFirst({
    where: { userId, garageId: input.garageId, deletedAt: null },
    select: { id: true },
  });

  if (!customer) {
    const conflicting = await prisma.customer.findFirst({
      where: { garageId: input.garageId, phone: user.phone, deletedAt: null, userId: null },
      select: { id: true },
    });
    if (conflicting) {
      throw new BusinessRuleError(
        "Garage đã có hồ sơ khách với số điện thoại này. Vui lòng xác thực số điện thoại để liên kết hồ sơ trước.",
      );
    }
    customer = await prisma.customer.create({
      data: {
        garageId: input.garageId,
        userId,
        name: user.name,
        phone: user.phone,
        email: user.email,
      },
      select: { id: true },
    });
  }

  return createGarageVehicle(input.garageId, userId, {
    ...input,
    customerId: customer.id,
  });
}
