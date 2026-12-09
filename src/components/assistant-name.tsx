"use client";

import { createContext, useContext, type ReactNode } from "react";

const AssistantNameContext = createContext("Assistant");

/** Gives client components the assistant's name that an admin chose in Settings. */
export function AssistantNameProvider({ name, children }: { name: string; children: ReactNode }) {
  return <AssistantNameContext.Provider value={name}>{children}</AssistantNameContext.Provider>;
}

export const useAssistantName = () => useContext(AssistantNameContext);
