import { errorMessage } from "@/lib/api";

import { useToast } from "./toast";

export function useUndoable(): (putBack: () => Promise<unknown>) => () => void {
  const toast = useToast();

  return (putBack) => () =>
    void putBack().catch((error: unknown) =>
      toast({ message: `Couldn't undo. ${errorMessage(error)}` }),
    );
}
