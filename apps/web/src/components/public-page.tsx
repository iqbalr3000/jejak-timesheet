import type { ReactNode } from "react";

import { LogoIcon } from "./icons";

type Props = { title: string; intro?: ReactNode; children: ReactNode };

export function PublicPage({ title, intro, children }: Props) {
  return (
    <main className="mx-auto max-w-110 px-5 pt-10 pb-20 sm:pt-20">
      <p className="mb-8 flex items-center gap-2 font-display text-xl font-semibold">
        <LogoIcon />
        jejak
      </p>
      <h1 className="text-3xl">{title}</h1>
      {intro && <p className="mt-2 text-muted wrap-anywhere">{intro}</p>}
      <div className="mt-6">{children}</div>
    </main>
  );
}
