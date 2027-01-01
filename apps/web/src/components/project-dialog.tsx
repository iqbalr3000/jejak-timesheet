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
import { type FormEvent, useEffect, useId, useRef, useState } from "react";

import { errorMessage, hasErrorCode } from "@/lib/api";
import { useFocusOnFirstError } from "@/lib/focus";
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
  const isLoaded = settings && projects.data && (!isFirst || unassigned.data);

  if (loadError && !isLoaded) {
    return (
      <div className="p-6">
        <h2 id={TITLE_ID} className="mb-4 text-xl">
          New project
        </h2>
        <AlertBox>{errorMessage(loadError)}</AlertBox>
      </div>
    );
  }

  if (!isLoaded) {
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
  const form = useFocusOnFirstError(errors);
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
    <form ref={form} onSubmit={submit} noValidate className="grid gap-4 p-6">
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
  const [step, setStep] = useState<"edit" | "renameClient" | "backToEdit">("edit");

  if (step === "renameClient" && project.client) {
    return (
      <RenameClientForm
        client={project.client}
        onCancel={() => setStep("backToEdit")}
        onDone={onDone}
      />
    );
  }

  return (
    <EditProjectForm
      project={project}
      focusesRename={step === "backToEdit"}
      onRenameClient={() => setStep("renameClient")}
      onDone={onDone}
    />
  );
}

function EditProjectForm({
  project,
  focusesRename,
  onRenameClient,
  onDone,
}: {
  project: Project;
  focusesRename: boolean;
  onRenameClient: () => void;
  onDone: () => void;
}) {
  const saved = { name: project.name, client: project.client?.name ?? "", key: project.key };
  const [values, setValues] = useState<FormValues>(saved);
  const [errors, setErrors] = useState<FormErrors>({});
  const form = useFocusOnFirstError(errors);
  const renameButton = useRef<HTMLButtonElement>(null);
  const patch = usePatchProject();
  const toast = useToast();
  const changes: Partial<FormValues> = {
    ...(values.name !== saved.name && { name: values.name }),
    ...(values.client !== saved.client && { client: values.client }),
    ...(values.key !== saved.key && { key: values.key }),
  };
  const isUnchanged = Object.keys(changes).length === 0;

  useEffect(() => {
    if (focusesRename) {
      renameButton.current?.focus();
    }
  }, [focusesRename]);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const found = schemaErrors(createProjectSchema, values);
    setErrors(found);

    if (Object.keys(found).length > 0) {
      return;
    }

    if (isUnchanged) {
      onDone();
      return;
    }

    patch.mutate(
      { id: project.id, patch: changes },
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
    <form ref={form} onSubmit={submit} noValidate className="grid gap-4 p-6">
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
          ref={renameButton}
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
  const [errors, setErrors] = useState<FormErrors>({});
  const form = useFocusOnFirstError(errors);
  const rename = useRenameClient();
  const toast = useToast();

  useEffect(() => {
    form.current?.querySelector("input")?.focus();
  }, [form]);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const found = schemaErrors(patchClientSchema, { name });
    setErrors(found);

    if (Object.keys(found).length > 0) {
      return;
    }

    rename.mutate(
      { id: client.id, name },
      {
        onSuccess: (renamed) => {
          toast({ message: `Renamed ${client.name} to ${renamed.name}` });
          onDone();
        },
        onError: (error) => setErrors({ name: errorMessage(error) }),
      },
    );
  };

  return (
    <form ref={form} onSubmit={submit} noValidate className="grid gap-4 p-6">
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
        error={errors.name}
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
    <fieldset
      data-invalid={error ? true : undefined}
      aria-describedby={error ? "project-existing-error" : undefined}
    >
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
