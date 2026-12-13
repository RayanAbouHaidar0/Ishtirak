import "dotenv/config";
import { hash } from "bcryptjs";
import { z } from "zod";
import { UserRole } from "@/app/generated/prisma/enums";
import { prisma } from "@/app/lib/prisma-client";
import { newPasswordSchema } from "@/app/lib/auth/credentials";

const bootstrapSchema = z.object({
  name: z.string().trim().min(2).max(255),
  email: z.string().trim().toLowerCase().pipe(z.email()),
  password: newPasswordSchema,
});

async function main() {
  const parsed = bootstrapSchema.safeParse({
    name: process.env.BOOTSTRAP_OPERATOR_NAME,
    email: process.env.BOOTSTRAP_OPERATOR_EMAIL,
    password: process.env.BOOTSTRAP_OPERATOR_PASSWORD,
  });

  if (!parsed.success) {
    throw new Error(
      "Set BOOTSTRAP_OPERATOR_NAME, BOOTSTRAP_OPERATOR_EMAIL, and a 12+ character BOOTSTRAP_OPERATOR_PASSWORD."
    );
  }

  const passwordHash = await hash(parsed.data.password, 12);

  await prisma.$transaction(
    async (transaction) => {
      const operatorExists = await transaction.user.findFirst({
        where: { role: UserRole.OPERATOR },
        select: { id: true },
      });
      if (operatorExists) {
        throw new Error("An OPERATOR account already exists; bootstrap is one-time.");
      }

      await transaction.user.create({
        data: {
          name: parsed.data.name,
          email: parsed.data.email,
          passwordHash,
          role: UserRole.OPERATOR,
          active: true,
        },
        select: { id: true },
      });
    },
    { isolationLevel: "Serializable" }
  );

  console.info(`Initial OPERATOR account created for ${parsed.data.email}.`);
}

main()
  .catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : "Bootstrap failed.");
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });