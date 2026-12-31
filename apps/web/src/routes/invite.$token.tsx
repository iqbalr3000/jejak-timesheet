import { acceptInviteSchema, type InvitePreview, personNameSchema } from "@jejak/shared/auth";
import { createFileRoute, Link, redirect } from "@tanstack/react-router";
import { type FormEvent, useState } from "react";

import { AlertBox } from "@/components/alert-box";
import { FormField } from "@/components/form-field";
import { PublicPage } from "@/components/public-page";
import { useToast } from "@/components/toast";
import { useEnterApp } from "@/lib/access";
import { fetchInvitePreview, useAcceptInvite } from "@/lib/account-queries";
import { errorMessage, fieldErrors, hasErrorCode } from "@/lib/api";
import { schemaErrors } from "@/lib/validation";

export const Route = createFileRoute("/invite/$token")({
  loader: async ({ params }): Promise<InvitePreview | null> => {
    try {
      return await fetchInvitePreview(params.token);
    } catch (error) {
      if (hasErrorCode(error, "invite_invalid")) {
        return null;
      }

      if (hasErrorCode(error, "setup_required")) {
        throw redirect({ to: "/setup", replace: true });
      }

      throw error;
    }
  },
  component: InvitePage,
  errorComponent: ({ error }) => (
    <PublicPage title="Couldn't open this link">
      <AlertBox>{errorMessage(error)}</AlertBox>
    </PublicPage>
  ),
});

const inviteFormSchema = acceptInviteSchema.extend({ name: personNameSchema });

function InvitePage() {
  const invite = Route.useLoaderData();

  if (!invite) {
    return <InvalidLink />;
  }

  return <AcceptForm invite={invite} />;
}

function InvalidLink() {
  return (
    <PublicPage title="This link doesn't work anymore">
      <p>
        It was already used, has expired, or was revoked. Ask the owner of this install for a new
        one.
      </p>
      <Link to="/login" className="btn mt-5">
        Go to sign in
      </Link>
    </PublicPage>
  );
}

function AcceptForm({ invite }: { invite: InvitePreview }) {
  const { token } = Route.useParams();
  const isReset = invite.kind === "password_reset";
  const [name, setName] = useState("");
  const [password, setPassword] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const accept = useAcceptInvite(token);
  const enterApp = useEnterApp();
  const toast = useToast();
  const hasFieldErrors = Object.keys(errors).length > 0;

  if (hasErrorCode(accept.error, "invite_invalid")) {
    return <InvalidLink />;
  }

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const body = isReset ? { password } : { name, password };
    const found = schemaErrors(isReset ? acceptInviteSchema : inviteFormSchema, body);
    setErrors(found);

    if (Object.keys(found).length > 0) {
      return;
    }

    accept.mutate(body, {
      onSuccess: (settings) => {
        enterApp(settings);
        toast({ message: isReset ? "Password changed" : "Welcome to Jejak" });
      },
      onError: (error) => setErrors(fieldErrors(error)),
    });
  };

  return (
    <PublicPage
      title={isReset ? "Set a new password" : "Join Jejak"}
      intro={
        <>
          {isReset ? "For " : "You were invited as "}
          <strong className="font-semibold text-ink">{invite.email}</strong>.
        </>
      }
    >
      <form onSubmit={submit} noValidate className="grid gap-5">
        {accept.isError && !hasFieldErrors && <AlertBox>{errorMessage(accept.error)}</AlertBox>}
        <input type="email" hidden readOnly autoComplete="username" value={invite.email} />
        {!isReset && (
          <FormField
            id="invite-name"
            label="Your name"
            hint="Your team sees this name."
            autoComplete="name"
            placeholder="First and last name"
            value={name}
            onValue={setName}
            error={errors.name}
          />
        )}
        <FormField
          id="invite-password"
          label={isReset ? "New password" : "Password"}
          hint="At least 12 characters."
          type="password"
          autoComplete="new-password"
          value={password}
          onValue={setPassword}
          error={errors.password}
        />
        {isReset && (
          <p className="rounded-lg bg-surface p-3 text-sm">
            Your other devices will be signed out. API tokens keep working, so check in Settings
            that you know all of them.
          </p>
        )}
        <button type="submit" className="btn btn-primary" disabled={accept.isPending}>
          {accept.isPending ? "Saving…" : isReset ? "Save and sign in" : "Join"}
        </button>
      </form>
    </PublicPage>
  );
}
