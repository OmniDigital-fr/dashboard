import { test, expect } from "@playwright/test";
import { randomUUID } from "node:crypto";
import { createDb } from "../apps/api/src/db.js";
import { hashPassword } from "../apps/api/src/password.js";
test("connexion, tâche persistante, marque isolée, navigation et mobile", async ({
  page,
}) => {
  const db = createDb();
  const suffix = randomUUID();
  const password = randomUUID();
  let uid = "";
  const ids: string[] = [];
  try {
    const user = await db.user.create({
      data: {
        email: `browser-${suffix}@example.test`,
        name: "Camille",
        passwordHash: await hashPassword(password),
      },
    });
    uid = user.id;
    for (const name of ["Agence", "Boutique"]) {
      const b = await db.brand.create({
        data: {
          name: `${name} ${suffix}`,
          memberships: { create: { userId: user.id, role: "ADMIN" } },
        },
      });
      ids.push(b.id);
    }
    await page.goto("/");
    await page.getByLabel("Adresse e-mail").fill(user.email);
    await page.getByLabel("Mot de passe", { exact: true }).fill(password);
    await page.getByRole("button", { name: "Se connecter" }).click();
    await expect(
      page.getByRole("heading", { name: "Bonjour, Camille." }),
    ).toBeVisible();
    await page
      .getByRole("textbox", { name: "Nouvelle tâche" })
      .fill("Préparer le lancement");
    await page.getByRole("button", { name: "Ajouter", exact: true }).click();
    await expect(
      page.getByText("Préparer le lancement", { exact: true }).first(),
    ).toBeVisible();
    await page.screenshot({ path: "/tmp/omni-desktop.png", fullPage: true });
    await page.reload();
    await expect(page.getByRole("checkbox")).toHaveCount(1);
    await page.getByRole("checkbox").check();
    await expect(page.getByRole("checkbox")).toBeChecked();
    await page.getByLabel("Marque active").selectOption(ids[1]);
    await expect(page.getByRole("checkbox")).toHaveCount(0);
    await page.getByRole("button", { name: "Paramètres", exact: true }).click();
    await expect(
      page.getByRole("heading", { name: "Marques et profil" }),
    ).toBeVisible();
    await page.getByRole("button", { name: "Assistant IA" }).click();
    await expect(
      page.getByRole("heading", { name: "Assistant IA : module à venir" }),
    ).toBeVisible();
    await page.setViewportSize({ width: 390, height: 844 });
    await page.getByRole("button", { name: "Afficher le menu" }).click();
    await page
      .getByRole("button", { name: "Vue d’ensemble", exact: true })
      .click();
    await expect(
      page.getByRole("heading", { name: "Bonjour, Camille." }),
    ).toBeVisible();
    await page.screenshot({ path: "/tmp/omni-mobile.png", fullPage: true });
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBeTruthy();
    await page.getByRole("button", { name: "Afficher le menu" }).click();
    await page.getByRole("button", { name: "Se déconnecter" }).click();
    await expect(
      page.getByRole("button", { name: "Se connecter" }),
    ).toBeVisible();
  } finally {
    if (uid) await db.user.delete({ where: { id: uid } });
    await db.brand.deleteMany({ where: { id: { in: ids } } });
    await db.$disconnect();
  }
});
