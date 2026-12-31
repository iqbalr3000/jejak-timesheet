import { loginRequestSchema } from "@jejak/shared/auth";
import { createFileRoute, redirect } from "@tanstack/react-router";
import { type FormEvent, useState } from "react";
import { z } from "zod";

import { AlertBox } from "@/components/alert-box";
import { FormField } from "@/components/form-field";
import { PublicPage } from "@/components/public-page";
import { checkAccess, safeRedirectPath, useEnterApp } from "@/lib/access";
import { useLogin } from "@/lib/account-queries";
import { errorMessage } from "@/lib/api";
import { schemaErrors } from "@/lib/validation";

const searchSchema = z.object({
  redirect: z.string().optional().catch(undefined),
  expired: z.boolean().optional().catch(undefined),
});

export const Route = createFileRoute("/login")({
  validateSearch: searchSchema,
  beforeLoad: async ({ context, search }) => {
    const access = await checkAccess(context.queryClient);

    if (access === "signed_in") {
      throw redirect({ href: safeRedirectPath(search.redirect), replace: true });
    }

    if (access === "setup_required") {
      throw redirect({ to: "/setup", replace: true });
    }
  },
  component: LoginPage,
});

function LoginPage() {
  const search = Route.useSearch();
  const [form, setForm] = useState({ email: "", password: "" });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const login = useLogin();
  const enterApp = useEnterApp();

  const set = (field: keyof typeof form) => (value: string) =>
    setForm((current) => ({ ...current, [field]: value }));

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const found = schemaErrors(loginRequestSchema, form);
    setErrors(found);

    if (Object.keys(found).length > 0) {
      return;
    }

    login.mutate(form, { onSuccess: (settings) => enterApp(settings, search.redirect) });
  };

  return (
    <PublicPage title="Sign in">
      <form onSubmit={submit} noValidate className="grid gap-5">
        {search.expired && !login.isError && (
          <p role="status" className="rounded-lg bg-surface p-3 text-sm">
            Your session ended. Sign in to go back to where you were.
          </p>
        )}
        {login.isError && <AlertBox>{errorMessage(login.error)}</AlertBox>}
        <FormField
          id="login-email"
          label="Email"
          type="email"
          autoComplete="username"
          placeholder="name@company.com"
          value={form.email}
          onValue={set("email")}
          error={errors.email}
        />
        <FormField
          id="login-password"
          label="Password"
          type="password"
          autoComplete="current-password"
          value={form.password}
          onValue={set("password")}
          error={errors.password}
        />
        <button type="submit" className="btn btn-primary" disabled={login.isPending}>
          {login.isPending ? "Signing in…" : "Sign in"}
        </button>
        <p className="text-sm text-muted">
          Forgot your password? Ask the owner of this install for a reset link.
        </p>
      </form>
    </PublicPage>
  );
}
