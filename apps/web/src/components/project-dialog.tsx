import {
  type Client,
  createProjectSchema,
  MAX_CLIENT_NAME_LENGTH,
  MAX_PROJECT_KEY_LENGTH,
  MAX_PROJECT_NAME_LENGTH,
  type Project,
  patchClientSchema,
  suggestProjectKey,
} from "@jejak/shared/projects";
import { useNavigate } from "@tanstack/react-router";
import { type FormEvent, useId, useState } from "react";

import { errorMessage, hasErrorCode } from "@/lib/api";
import {
  useCreateProject,
  usePatchProject,
  useProjects,
  useRenameClient,
  useUnassignedEntries,
} from "@/lib/project-queries";
import { clientsOf } from "@/lib/projects";
import { useSettings } from "@/lib/queries";
import { schemaErrors } from "@/lib/validation";

import { AlertBox } from "./alert-box";
import { FieldError } from "./field-error";
import { FormField } from "./form-field";
import { Modal } from "./modal";
import { useToast } from "./toast";

const TITLE_ID = "project-dialog-title";

export type ProjectDialogMode = { kind: "create" } | { kind: "edit"; project: Project };

export function ProjectDialog({
  mode,
  onClose,
}: {
  mode: ProjectDialogMode | null;
  onClose: () => void;
}) {
  return (
    <Modal titleId={TITLE_ID} isOpen={mode !== null} onClose={onClose}>
      {mode?.kind === "create" && <CreateProject onDone={onClose} />}
      {mode?.kind === "edit" && <EditProject project={mode.project} onDone={onClose} />}
    </Modal>
  );
}

type FormValues = { name: string; client: string; key: string };
type FormErrors = Record<string, string>;

function CreateProject({ onDone }: { onDone: () => void }) {
  const settings = useSettings().data;
  const projects = useProjects();
  const isFirst = projects.data?.length === 0;
  const unassigned = useUnassignedEntries({ enabled: isFirst });
  const loadError = projects.error ?? unassigned.error;

  if (loadError) {
    return (
      <div className="p-6">
        <h2 id={TITLE_ID} className="mb-4 text-xl">
          New project
        </h2>
        <AlertBox>{errorMessage(loadError)}</AlertBox>
      </div>
    );
  }

  if (!settings || !projects.data || (isFirst && !unassigned.data)) {
    return (
      <p id={TITLE_ID} className="p-6 text-muted">
        Loading…
      </p>
    );
  }

  return (
    <CreateProjectForm
      initialClient={isFirst ? settings.client : ""}
      entriesToOffer={isFirst ? (unassigned.data?.count ?? 0) : 0}
      onDone={onDone}
    />
  );
}

function CreateProjectForm({
  initialClient,
  entriesToOffer,
  onDone,
}: {
  initialClient: string;
  entriesToOffer: number;
  onDone: () => void;
}) {
  const [offered] = useState(entriesToOffer);
  const [values, setValues] = useState<FormValues>({ name: "", client: initialClient, key: "" });
  const [isKeyTyped, setIsKeyTyped] = useState(false);
  const [includeExisting, setIncludeExisting] = useState<boolean>();
  const [errors, setErrors] = useState<FormErrors>({});
  const projects = useProjects().data ?? [];
  const create = useCreateProject();
  const navigate = useNavigate();
  const toast = useToast();

  const change = (patch: Partial<FormValues>) => {
    if (patch.key !== undefined) {
      setIsKeyTyped(true);
    }

    setValues((current) => ({
      ...current,
      ...(patch.name !== undefined && !isKeyTyped && { key: suggestProjectKey(patch.name) }),
      ...patch,
    }));
  };

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const found = schemaErrors(createProjectSchema, values);

    if (offered > 0 && includeExisting === undefined) {
      found.existing = "Choose Yes or No.";
    }

    setErrors(found);

    if (Object.keys(found).length > 0) {
      return;
    }

    const knownClients = clientsOf(projects);

    create.mutate(
      { ...values, ...(includeExisting && { includeExistingEntries: true }) },
      {
        onSuccess: (project) => {
          const isNewClient =
            project.client !== null && !knownClients.some(({ id }) => id === project.client?.id);

          toast({
            message: `Created ${project.name}`,
            action: isNewClient
              ? {
                  label: `Set limits for ${project.client?.name}`,
                  run: () => void navigate({ to: "/team" }),
                }
              : undefined,
          });
          onDone();
          void navigate({ to: "/projects/$key", params: { key: project.key } });
        },
        onError: (error) => setErrors(takenKeyError(error)),
      },
    );
  };

  return (
    <form onSubmit={submit} noValidate className="grid gap-4 p-6">
      <h2 id={TITLE_ID} className="text-xl">
        New project
      </h2>
      <SaveError error={create.error} />
      <ProjectFields values={values} errors={errors} onChange={change} />
      {offered > 0 && (
        <ExistingEntriesQuestion
          count={offered}
          answer={includeExisting}
          error={errors.existing}
          onAnswer={setIncludeExisting}
        />
      )}
      <FormButtons
        label="Create project"
        pendingLabel="Creating…"
        isPending={create.isPending}
        onCancel={onDone}
      />
    </form>
  );
}

function EditProject({ project, onDone }: { project: Project; onDone: () => void }) {
  const [isRenamingClient, setIsRenamingClient] = useState(false);

  if (isRenamingClient && project.client) {
    return (
      <RenameClientForm
        client={project.client}
        onCancel={() => setIsRenamingClient(false)}
        onDone={onDone}
      />
    );
  }

  return (
    <EditProjectForm
      project={project}
      onRenameClient={() => setIsRenamingClient(true)}
      onDone={onDone}
    />
  );
}

function EditProjectForm({
  project,
  onRenameClient,
  onDone,
}: {
  project: Project;
  onRenameClient: () => void;
  onDone: () => void;
}) {
  const saved = { name: project.name, client: project.client?.name ?? "", key: project.key };
  const [values, setValues] = useState<FormValues>(saved);
  const [errors, setErrors] = useState<FormErrors>({});
  const patch = usePatchProject();
  const toast = useToast();
  const isUnchanged =
    values.name === saved.name && values.client === saved.client && values.key === saved.key;

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const found = schemaErrors(createProjectSchema, values);
    setErrors(found);

    if (Object.keys(found).length > 0) {
      return;
    }

    patch.mutate(
      { id: project.id, patch: values },
      {
        onSuccess: ({ name }) => {
          toast({ message: `Saved ${name}` });
          onDone();
        },
        onError: (error) => setErrors(takenKeyError(error)),
      },
    );
  };

  return (
    <form onSubmit={submit} noValidate className="grid gap-4 p-6">
      <h2 id={TITLE_ID} className="text-xl">
        Edit project
      </h2>
      <SaveError error={patch.error} />
      <ProjectFields
        values={values}
        errors={errors}
        onChange={(next) => setValues((current) => ({ ...current, ...next }))}
      />
      {project.client && isUnchanged && (
        <button
          type="button"
          className="btn justify-self-start whitespace-normal"
          onClick={onRenameClient}
        >
          Rename {project.client.name} everywhere
        </button>
      )}
      <FormButtons
        label="Save"
        pendingLabel="Saving…"
        isPending={patch.isPending}
        onCancel={onDone}
      />
    </form>
  );
}

function RenameClientForm({
  client,
  onCancel,
  onDone,
}: {
  client: Client;
  onCancel: () => void;
  onDone: () => void;
}) {
  const [name, setName] = useState(client.name);
  const [error, setError] = useState<string>();
  const rename = useRenameClient();
  const toast = useToast();

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const found = schemaErrors(patchClientSchema, { name }).name;
    setError(found);

    if (found) {
      return;
    }

    rename.mutate(
      { id: client.id, name },
      {
        onSuccess: (renamed) => {
          toast({ message: `Renamed ${client.name} to ${renamed.name}` });
          onDone();
        },
        onError: (failure) => setError(errorMessage(failure)),
      },
    );
  };

  return (
    <form onSubmit={submit} noValidate className="grid gap-4 p-6">
      <h2 id={TITLE_ID} className="text-xl">
        Rename client
      </h2>
      <FormField
        id="client-name"
        label="Client"
        hint="Changes the name on all of this client's projects and reports."
        autoComplete="off"
        maxLength={MAX_CLIENT_NAME_LENGTH}
        value={name}
        onValue={setName}
        error={error}
      />
      <FormButtons
        label="Rename"
        pendingLabel="Renaming…"
        isPending={rename.isPending}
        onCancel={onCancel}
      />
    </form>
  );
}

function takenKeyError(error: Error): FormErrors {
  return hasErrorCode(error, "conflict") ? { key: error.message } : {};
}

function SaveError({ error }: { error: Error | null }) {
  if (!error || hasErrorCode(error, "conflict")) {
    return null;
  }

  return <AlertBox>{errorMessage(error)}</AlertBox>;
}

function ProjectFields({
  values,
  errors,
  onChange,
}: {
  values: FormValues;
  errors: FormErrors;
  onChange: (patch: Partial<FormValues>) => void;
}) {
  const clientListId = useId();
  const clients = clientsOf(useProjects().data ?? []);

  return (
    <>
      <FormField
        id="project-name"
        label="Name"
        autoComplete="off"
        placeholder="e.g. Shop rebuild"
        maxLength={MAX_PROJECT_NAME_LENGTH}
        value={values.name}
        onValue={(name) => onChange({ name })}
        error={errors.name}
      />
      <div>
        <FormField
          id="project-client"
          label="Client (optional)"
          hint="Shown on reports."
          autoComplete="off"
          placeholder="Pick one or type a new name"
          list={clientListId}
          maxLength={MAX_CLIENT_NAME_LENGTH}
          value={values.client}
          onValue={(client) => onChange({ client })}
          error={errors.client}
        />
        <datalist id={clientListId}>
          {clients.map((client) => (
            <option key={client.id} value={client.name} />
          ))}
        </datalist>
      </div>
      <FormField
        id="project-key"
        label="Short code"
        hint="Starts every task number, such as SHOP-12."
        autoComplete="off"
        placeholder="e.g. SHOP"
        maxLength={MAX_PROJECT_KEY_LENGTH}
        value={values.key}
        onValue={(key) => onChange({ key: key.toUpperCase() })}
        error={errors.key}
      />
    </>
  );
}

function ExistingEntriesQuestion({
  count,
  answer,
  error,
  onAnswer,
}: {
  count: number;
  answer: boolean | undefined;
  error?: string;
  onAnswer: (answer: boolean) => void;
}) {
  const options = [
    { value: true, label: "Yes" },
    { value: false, label: "No" },
  ];

  return (
    <fieldset aria-describedby={error ? "project-existing-error" : undefined}>
      <legend className="label">
        You have {count} {count === 1 ? "entry" : "entries"} without a project. Put{" "}
        {count === 1 ? "it" : "them"} in this one?
      </legend>
      <div className="flex gap-5">
        {options.map((option) => (
          <label key={option.label} className="flex min-h-11 cursor-pointer items-center gap-2">
            <input
              type="radio"
              name="project-existing"
              className="size-4 accent-accent"
              checked={answer === option.value}
              onChange={() => onAnswer(option.value)}
            />
            {option.label}
          </label>
        ))}
      </div>
      <FieldError id="project-existing-error" message={error} />
    </fieldset>
  );
}

function FormButtons({
  label,
  pendingLabel,
  isPending,
  onCancel,
}: {
  label: string;
  pendingLabel: string;
  isPending: boolean;
  onCancel: () => void;
}) {
  return (
    <div className="flex flex-wrap justify-end gap-3">
      <button type="button" className="btn" onClick={onCancel}>
        Cancel
      </button>
      <button type="submit" className="btn btn-primary" disabled={isPending}>
        {isPending ? pendingLabel : label}
      </button>
    </div>
  );
}
