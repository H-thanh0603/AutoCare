"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";

import { createPortalVehicleAction } from "@/features/vehicles/actions";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

interface GarageOption {
  id: string;
  name: string;
}

/**
 * Customer-side vehicle registration. Deliberately simpler than the staff
 * VehicleForm: no owner picker (the owner is the session user) and the garage
 * choice decides which garage can see the vehicle.
 */
export function PortalVehicleForm({ garages }: { garages: GarageOption[] }) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    setError(null);
    startTransition(async () => {
      const result = await createPortalVehicleAction(formData);
      if (result.ok) {
        toast.success("Đã thêm xe thành công.");
        router.push(`/tai-khoan/xe/${result.data.id}`);
        return;
      }
      setError(result.message);
    });
  }

  return (
    <form onSubmit={onSubmit} className="grid gap-4">
      {error ? (
        <Alert variant="destructive" role="alert">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      ) : null}

      <div className="grid gap-2">
        <Label htmlFor="garageId">Garage</Label>
        <select
          id="garageId"
          name="garageId"
          required
          className="h-9 rounded-lg border border-input bg-background px-2 text-sm"
        >
          {garages.map((garage) => (
            <option key={garage.id} value={garage.id}>
              {garage.name}
            </option>
          ))}
        </select>
      </div>

      <div className="grid gap-2">
        <Label htmlFor="licensePlate">Biển số</Label>
        <Input id="licensePlate" name="licensePlate" required placeholder="30X-999.99" />
      </div>

      <div className="grid gap-2">
        <Label htmlFor="vin">VIN</Label>
        <Input id="vin" name="vin" placeholder="Số khung (nếu có)" />
      </div>

      <div className="grid grid-cols-2 gap-4">
        <div className="grid gap-2">
          <Label htmlFor="brand">Hãng xe</Label>
          <Input id="brand" name="brand" required placeholder="Toyota" />
        </div>
        <div className="grid gap-2">
          <Label htmlFor="model">Model</Label>
          <Input id="model" name="model" required placeholder="Camry 2.5Q" />
        </div>
      </div>

      <div className="grid grid-cols-2 gap-4">
        <div className="grid gap-2">
          <Label htmlFor="year">Năm sản xuất</Label>
          <Input id="year" name="year" inputMode="numeric" placeholder="2024" />
        </div>
        <div className="grid gap-2">
          <Label htmlFor="color">Màu xe</Label>
          <Input id="color" name="color" placeholder="Đen" />
        </div>
      </div>

      <div className="grid gap-2">
        <Label htmlFor="currentKm">Số km hiện tại</Label>
        <Input id="currentKm" name="currentKm" inputMode="numeric" placeholder="5000" />
      </div>

      <input type="hidden" name="engineNumber" value="" />

      <Button type="submit" disabled={isPending}>
        {isPending ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : null}
        Thêm xe
      </Button>
    </form>
  );
}
