import type { ReactElement, ReactNode } from "react";
import { Header } from "./header";
import { Main, Shell } from "./shell";
import { Sidebar } from "./sidebar";

export interface AdmigoLayoutProps {
  readonly children: ReactNode;
}

export function DefaultLayout({ children }: AdmigoLayoutProps): ReactElement {
  return (
    <Shell>
      <Sidebar />
      <Main>
        <Header />
        {children}
      </Main>
    </Shell>
  );
}
