import { useRouter } from "@tanstack/react-router";

const PANEL_MIN_WIDTH = 1000;

export function useOpenTask(): (taskKey: string) => void {
  const router = useRouter();

  return (taskKey) => {
    const isOnTaskPage = router.state.location.pathname.startsWith("/tasks/");

    if (isOnTaskPage || window.innerWidth < PANEL_MIN_WIDTH) {
      void router.navigate({ to: "/tasks/$ref", params: { ref: taskKey } });
    } else {
      void router.navigate({ to: ".", search: (current) => ({ ...current, task: taskKey }) });
    }
  };
}
