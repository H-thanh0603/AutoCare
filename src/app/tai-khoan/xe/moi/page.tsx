import type { Metadata } from "next";

import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { requireUserPage } from "@/features/auth/guards";
import { PortalVehicleForm } from "@/features/vehicles/portal-vehicle-form";
import { prisma } from "@/lib/prisma";

export const metadata: Metadata = { title: "Thêm xe" };

export default async function PortalNewVehiclePage() {
  await requireUserPage("/tai-khoan/xe/moi");
  const garages = await prisma.garage.findMany({
    where: {},
    select: { id: true, name: true },
    orderBy: { name: "asc" },
  });

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold">Thêm xe</h1>
        <p className="text-sm text-muted-foreground">
          Đăng ký xe của bạn để đặt lịch và theo dõi bảo dưỡng tại garage.
        </p>
      </div>
      <Card>
        <CardHeader>
          <CardTitle>Thông tin xe</CardTitle>
        </CardHeader>
        <CardContent>
          <PortalVehicleForm garages={garages} />
        </CardContent>
      </Card>
    </div>
  );
}
