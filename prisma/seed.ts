import { createDb } from "../apps/api/src/db.js";
import { z } from "zod";
import { hashPassword } from "../apps/api/src/password.js";
const db = createDb();
try {
  const email = z.email().parse(process.env.ADMIN_EMAIL).toLowerCase();
  const password = z
    .string()
    .min(14)
    .max(256)
    .parse(process.env.ADMIN_PASSWORD);
  if (await db.user.count())
    throw new Error("Initialisation refusée : un utilisateur existe déjà");
  await db.$transaction(async (tx) => {
    const user = await tx.user.create({
      data: {
        email,
        name: process.env.ADMIN_NAME || "Administrateur",
        passwordHash: await hashPassword(password),
      },
    });
    for (const name of [
      "Omni Digital",
      "SBE Boutique",
      "BROKEN ARMS Lifestyle",
      "BROKEN ARMS – Les Bras Cassés",
    ])
      await tx.brand.create({
        data: {
          name,
          memberships: { create: { userId: user.id, role: "ADMIN" } },
        },
      });
  });
  console.log("Administrateur et espaces initialisés.");
} finally {
  await db.$disconnect();
}
