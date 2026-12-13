"use server";

import { signIn, signOut } from "@/auth";
import { credentialsSchema } from "@/app/lib/auth/credentials";

export type LoginState = { error?: string } | undefined;

export async function loginAction(
  _previousState: LoginState,
  formData: FormData
): Promise<LoginState> {
  const parsed = credentialsSchema.safeParse({
    email: formData.get("email"),
    password: formData.get("password"),
  });

  if (!parsed.success) {
    return { error: "Enter a valid email address and password." };
  }

  try {
    await signIn("credentials", {
      ...parsed.data,
      redirectTo: "/dashboard",
    });
  } catch (error) {
    if (
      typeof error === "object" &&
      error !== null &&
      "type" in error &&
      error.type === "CredentialsSignin"
    ) {
      return { error: "Email or password is incorrect." };
    }
    throw error;
  }

  return undefined;
}

export async function logoutAction() {
  await signOut({ redirectTo: "/login" });
}