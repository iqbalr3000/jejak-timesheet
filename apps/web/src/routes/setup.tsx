import { setupRequestSchema } from "@jejak/shared/auth";
import { createFileRoute, redirect } from "@tanstack/react-router";
import { type FormEvent, useState } from "react";

import { AlertBox } from "@/components/alert-box";
import { FormField } from "@/components/form-field";
import { PublicPage } from "@/components/public-page";
import { checkAccess, useEnterApp } from "@/lib/access";
import { useSetup } from "@/lib/account-queries";
import { errorMessage, fieldErrors, hasErrorCode } from "@/lib/api";
import { schemaErrors } from "@/lib/validation";

export const Route = createFileRoute("/setup")({
  beforeLoad: async ({ context }) => {
    const access = await checkAccess(context.queryClient);

    if (access === "signed_in" || access === "signed_out") {
      throw redirect({ to: "/" });
    }
  },
  component: SetupPage,
});

function serverErrors(error: unknown): Record<string, string> {
  return hasErrorCode(error, "invalid_setup_code")
    ? { code: "This code doesn't match. Use the latest one in the app log." }
    : fieldErrors(error);
}

function SetupPage() {
  const [form, setForm] = useState({ code: "", name: "", email: "", password: "" });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const setup = useSetup();
  const enterApp = useEnterApp();
  const hasFieldErrors = Object.keys(errors).length > 0;

  const set = (field: keyof typeof form) => (value: string) =>
    setForm((current) => ({ ...current, [field]: value }));

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const found = schemaErrors(setupRequestSchema, form);
    setErrors(found);

    if (Object.keys(found).length > 0) {
      return;
    }

    setup.mutate(form, {
      onSuccess: (settings) => enterApp(settings),
      onError: (error) => setErrors(serverErrors(error)),
    });
  };

  return (
    <PublicPage
      title="Set up Jejak"
      intro="Create the first account. Hours already tracked on this install will belong to it."
    >
      <form onSubmit={submit} noValidate className="grid gap-5">
        {setup.isError && !hasFieldErrors && <AlertBox>{errorMessage(setup.error)}</AlertBox>}
        <FormField
          id="setup-code"
          label="Setup code"
          hint={
            <>
              Printed in the app log: <code>docker compose logs app</code>
            </>
          }
          autoComplete="off"
          spellCheck={false}
          value={form.code}
          onValue={set("code")}
          error={errors.code}
        />
        <FormField
          id="setup-name"
          label="Your name"
          hint="Shown on the report header."
          autoComplete="name"
          placeholder="First and last name"
          value={form.name}
          onValue={set("name")}
          error={errors.name}
        />
        <FormField
          id="setup-email"
          label="Email"
          type="email"
          autoComplete="username"
          placeholder="name@company.com"
          value={form.email}
          onValue={set("email")}
          error={errors.email}
        />
        <FormField
          id="setup-password"
          label="Password"
          hint="At least 12 characters."
          type="password"
          autoComplete="new-password"
          value={form.password}
          onValue={set("password")}
          error={errors.password}
        />
        <button type="submit" className="btn btn-primary" disabled={setup.isPending}>
          {setup.isPending ? "Creating…" : "Create account"}
        </button>
      </form>
    </PublicPage>
  );
}
