import { type ApiToken, createApiTokenSchema } from "@jejak/shared/auth";
import { localDate } from "@jejak/shared/time";
import { type FormEvent, useState } from "react";

import { useApiTokens, useCreateApiToken, useDeleteApiToken } from "@/lib/account-queries";
import { errorMessage } from "@/lib/api";
import { shortDate } from "@/lib/dates";
import { schemaErrors } from "@/lib/validation";

import { AlertBox } from "./alert-box";
import { ConfirmDialog } from "./confirm-dialog";
import { FormField } from "./form-field";
import { PlusIcon } from "./icons";
import { Modal } from "./modal";
import { SecretValue } from "./secret-value";
import { useToast } from "./toast";

const TITLE_ID = "token-title";

export function ApiTokensSection({ timeZone }: { timeZone: string }) {
  const tokens = useApiTokens();
  const [isCreating, setIsCreating] = useState(false);
  const [deleting, setDeleting] = useState<ApiToken | null>(null);

  return (
    <section aria-labelledby="tokens-title" className="mt-12 max-w-140">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <h2 id="tokens-title" className="text-xl">
          API tokens
        </h2>
        <button type="button" className="btn" onClick={() => setIsCreating(true)}>
          <PlusIcon />
          Create token
        </button>
      </div>
      <p className="text-sm text-muted">
        For Claude and scripts. A token can read and change your tasks and hours, so keep it
        private. Others see its name next to changes made with it.
      </p>
      {tokens.isError && (
        <div className="mt-4">
          <AlertBox>{errorMessage(tokens.error)}</AlertBox>
        </div>
      )}
      {tokens.isPending && <p className="mt-4 text-muted">Loading…</p>}
      {tokens.data?.length === 0 && <p className="mt-4">No tokens yet.</p>}
      {tokens.data && tokens.data.length > 0 && (
        <ul className="mt-4 border-t border-line">
          {tokens.data.map((token) => (
            <li
              key={token.id}
              className="flex items-center justify-between gap-3 border-b border-line py-3"
            >
              <div className="min-w-0">
                <p className="font-medium wrap-anywhere">{token.name}</p>
                <p className="text-sm text-muted">
                  {token.lastUsedAt
                    ? `Last used ${shortDate(localDate(new Date(token.lastUsedAt), timeZone))}`
                    : "Never used"}
                </p>
              </div>
              <button
                type="button"
                className="btn btn-ghost"
                aria-label={`Delete ${token.name}`}
                onClick={() => setDeleting(token)}
              >
                Delete
              </button>
            </li>
          ))}
        </ul>
      )}
      <Modal titleId={TITLE_ID} isOpen={isCreating} onClose={() => setIsCreating(false)}>
        <CreateToken onDone={() => setIsCreating(false)} />
      </Modal>
      <DeleteToken token={deleting} onClose={() => setDeleting(null)} />
    </section>
  );
}

function CreateToken({ onDone }: { onDone: () => void }) {
  const [name, setName] = useState("");
  const [error, setError] = useState<string>();
  const create = useCreateApiToken();

  if (create.data) {
    return (
      <SecretValue
        titleId={TITLE_ID}
        title="Your new token"
        label="Token"
        value={create.data.token}
        onDone={onDone}
      >
        Copy it now, it isn't shown again. For the jejak skill in Claude Code, save it in{" "}
        <code>~/.config/jejak/token</code>.
      </SecretValue>
    );
  }

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const found = schemaErrors(createApiTokenSchema, { name });
    setError(found.name);

    if (!found.name) {
      create.mutate(name);
    }
  };

  return (
    <form onSubmit={submit} noValidate className="grid gap-4 p-6">
      <h2 id={TITLE_ID} className="text-xl">
        Create token
      </h2>
      {create.isError && <AlertBox>{errorMessage(create.error)}</AlertBox>}
      <FormField
        id="token-name"
        label="Name"
        hint="Shown next to changes made with it. “Claude” becomes “Raka via Claude”."
        autoComplete="off"
        placeholder="e.g. Claude"
        value={name}
        onValue={setName}
        error={error}
      />
      <div className="flex flex-wrap justify-end gap-3">
        <button type="button" className="btn" onClick={onDone}>
          Cancel
        </button>
        <button type="submit" className="btn btn-primary" disabled={create.isPending}>
          {create.isPending ? "Creating…" : "Create token"}
        </button>
      </div>
    </form>
  );
}

function DeleteToken({ token, onClose }: { token: ApiToken | null; onClose: () => void }) {
  const remove = useDeleteApiToken();
  const toast = useToast();

  const close = () => {
    remove.reset();
    onClose();
  };

  const confirm = () => {
    if (!token) {
      return;
    }

    remove.mutate(token.id, {
      onSuccess: () => {
        toast({ message: `Deleted “${token.name}”` });
        close();
      },
    });
  };

  return (
    <ConfirmDialog
      isOpen={token !== null}
      title={`Delete “${token?.name ?? ""}”?`}
      confirmLabel="Delete token"
      pendingLabel="Deleting…"
      isPending={remove.isPending}
      error={remove.error ? errorMessage(remove.error) : undefined}
      onConfirm={confirm}
      onClose={close}
    >
      Scripts that use it stop working right away.
    </ConfirmDialog>
  );
}
