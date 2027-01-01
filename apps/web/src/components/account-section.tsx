import { useQueryClient } from "@tanstack/react-query";
import { useRouter } from "@tanstack/react-router";

import { leaveApp } from "@/lib/access";
import { useLogout } from "@/lib/account-queries";
import { errorMessage, hasErrorCode } from "@/lib/api";
import { forgetUnsavedTexts } from "@/lib/unsaved-text";

import { useToast } from "./toast";

export function AccountSection({ email }: { email: string }) {
  const queryClient = useQueryClient();
  const router = useRouter();
  const logout = useLogout();
  const toast = useToast();

  const signOut = () =>
    logout.mutate(undefined, {
      onSuccess: () => {
        forgetUnsavedTexts();
        void leaveApp(queryClient, () => router.navigate({ to: "/login", replace: true }));
      },
      onError: (error) => {
        if (!hasErrorCode(error, "unauthorized")) {
          toast({ message: `You're still signed in. ${errorMessage(error)}` });
        }
      },
    });

  return (
    <section aria-labelledby="account-title" className="mt-12 max-w-140">
      <h2 id="account-title" className="mb-3 text-xl">
        Account
      </h2>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="wrap-anywhere">
          Signed in as <strong className="font-semibold">{email}</strong>
        </p>
        <button type="button" className="btn" onClick={signOut} disabled={logout.isPending}>
          {logout.isPending ? "Signing out…" : "Sign out"}
        </button>
      </div>
    </section>
  );
}
