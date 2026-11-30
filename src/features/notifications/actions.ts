"use server";

import { revalidatePath } from "next/cache";
import { markNotificationRead } from "@/data/notifications";
import { getSessionUser } from "@/lib/auth";
import { runAction, UnauthenticatedError } from "@/lib/errors";

export async function markNotificationReadFormAction(formData: FormData): Promise<void> {
  await runAction(async () => {
    // Any authenticated user may mark their OWN notifications read — this is
    // not a garage-permissioned operation. markNotificationRead scopes by user id.
    const user = await getSessionUser();
    if (!user) throw new UnauthenticatedError();
    await markNotificationRead(user.id, String(formData.get("notificationId") ?? ""));
    revalidatePath("/tai-khoan/thong-bao");
  });
}
