import { createContext } from "react";

export const NewProjectContext = createContext<() => void>(() => undefined);
