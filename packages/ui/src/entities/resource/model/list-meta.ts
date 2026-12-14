import { createContext, use } from "react";

type ListMeta = Readonly<Record<string, unknown>> | undefined;

const ListMetaContext = createContext<ListMeta>(undefined);

export const ListMetaScope = ListMetaContext;

export function useListMeta(): ListMeta {
  return use(ListMetaContext);
}
