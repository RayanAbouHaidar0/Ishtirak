import type { UserRole } from "@/app/generated/prisma/enums";
import { z } from "zod";

export const credentialsSchema = z.object({
  email: z.string().trim().toLowerCase().pipe(z.email()),
  password: z
    .string()
    .min(1)
    .refine((value) => Buffer.byteLength(value, "utf8") <= 72),
});

export const newPasswordSchema = z
  .string()
  .min(12)
  .refine((value) => Buffer.byteLength(value, "utf8") <= 72);

export type StaffUser = {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  sessionVersion: number;
};

type CredentialRecord = StaffUser & {
  active: boolean;
  passwordHash: string;
};

type CredentialDependencies = {
  isLocked(email: string): Promise<boolean>;
  findUserByEmail(email: string): Promise<CredentialRecord | null>;
  getDummyPasswordHash(): Promise<string>;
  verifyPassword(password: string, passwordHash: string): Promise<boolean>;
  recordFailure(email: string): Promise<void>;
  clearFailures(email: string): Promise<void>;
};

export async function authenticateCredentials(
  input: unknown,
  dependencies: CredentialDependencies
): Promise<StaffUser | null> {
  const parsed = credentialsSchema.safeParse(input);
  if (!parsed.success) return null;

  const { email, password } = parsed.data;
  if (await dependencies.isLocked(email)) return null;

  const user = await dependencies.findUserByEmail(email);
  const passwordHash =
    user?.passwordHash ?? (await dependencies.getDummyPasswordHash());
  const passwordMatches = await dependencies.verifyPassword(
    password,
    passwordHash
  );

  if (!user || !user.active || !passwordMatches) {
    await dependencies.recordFailure(email);
    return null;
  }

  await dependencies.clearFailures(email);
  const { id, name, role, sessionVersion } = user;
  return { id, name, email, role, sessionVersion };
}