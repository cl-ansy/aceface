"use client";

import { Provider } from "jotai";

import { atomStore } from "@/state/store";

type AtomStoreProviderProps = {
  children: React.ReactNode;
};

export default function AtomStoreProvider({
  children,
}: AtomStoreProviderProps) {
  return <Provider store={atomStore}>{children}</Provider>;
}
