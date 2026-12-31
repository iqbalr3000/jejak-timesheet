import type { ReactNode } from "react";

import { LogoIcon } from "./icons";

type Props = { title: string; intro?: ReactNode; children: ReactNode };

export function PublicPage({ title, intro, children }: Props) {
  return (
    <main className="min-h-dvh bg-bg px-5 pt-8 pb-16 sm:bg-frame sm:pt-20">
      <div className="mx-auto max-w-110 sm:rounded-xl sm:border sm:border-line sm:bg-bg sm:p-8">
        <p className="mb-7 flex items-center gap-2 text-lg font-bold">
          <LogoIcon />
          jejak
        </p>
        <h1 className="text-2xl">{title}</h1>
        {intro && <p className="mt-1.5 text-muted wrap-anywhere">{intro}</p>}
        <div className="mt-6">{children}</div>
      </div>
    </main>
  );
}
