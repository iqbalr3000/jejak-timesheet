import { initials } from "@/lib/format";

export function Avatar({ name }: { name: string }) {
  return (
    <span
      aria-hidden="true"
      className="inline-flex size-6.5 flex-none items-center justify-center rounded-full bg-hover text-[10.5px] font-semibold ring-1 ring-line"
    >
      {initials(name)}
    </span>
  );
}
