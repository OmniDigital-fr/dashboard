import type { PrismaClient } from "@prisma/client";
export function taskService(db: PrismaClient) {
  return {
    dashboard: async (brandId: string) => {
      const [tasks, activities] = await Promise.all([
        db.task.findMany({
          where: { brandId },
          orderBy: { createdAt: "desc" },
          take: 100,
        }),
        db.activity.findMany({
          where: { brandId },
          orderBy: { createdAt: "desc" },
          take: 20,
        }),
      ]);
      return { tasks, activities };
    },
    create: (brandId: string, actorId: string, title: string) =>
      db.$transaction(async (tx) => {
        const task = await tx.task.create({ data: { brandId, title } });
        await tx.activity.create({
          data: { brandId, actorId, message: `Tâche créée : ${title}` },
        });
        return task;
      }),
    setDone: (brandId: string, actorId: string, id: string, done: boolean) =>
      db.$transaction(async (tx) => {
        const changed = await tx.task.updateMany({
          where: { id, brandId },
          data: { done },
        });
        if (changed.count)
          await tx.activity.create({
            data: {
              brandId,
              actorId,
              message: done ? "Tâche terminée" : "Tâche rouverte",
            },
          });
        return changed;
      }),
  };
}
