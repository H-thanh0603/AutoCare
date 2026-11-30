/**
 * Deletes the appointment and vehicle created by the milestone-3 spec.
 * Runs as its own tsx process because the spec file itself cannot import app
 * modules (Playwright's transform does not handle the generated Prisma client
 * graph).
 */
import { prisma } from "../../src/lib/prisma";

async function main() {
  const [serviceRequest, plate] = process.argv.slice(2);
  if (!serviceRequest) throw new Error("usage: milestone-3-cleanup.ts <serviceRequest> [plate]");
  const appointments = await prisma.appointment.deleteMany({ where: { serviceRequest } });
  let vehicles = { count: 0 };
  if (plate) {
    const owned = await prisma.vehicle.findMany({ where: { licensePlate: plate }, select: { id: true } });
    const ids = owned.map((v) => v.id);
    await prisma.mileageLog.deleteMany({ where: { vehicleId: { in: ids } } });
    await prisma.vehicleOwnership.deleteMany({ where: { vehicleId: { in: ids } } });
    await prisma.vehicleTimelineEvent.deleteMany({ where: { vehicleId: { in: ids } } });
    vehicles = await prisma.vehicle.deleteMany({ where: { id: { in: ids } } });
  }
  console.log(JSON.stringify({ appointments: appointments.count, vehicles: vehicles.count }));
  await prisma.$disconnect();
}

main();
