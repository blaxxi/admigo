import { Crumbs, Header, HeaderActions, Main, NavTrigger, Shell, TopBar } from "@admigo/ui";
import type { AdmigoLayoutProps } from "@admigo/ui";
import type { ReactElement } from "react";

export function Layout({ children }: AdmigoLayoutProps): ReactElement {
  return (
    <Shell>
      <TopBar />
      <Main>
        <Header>
          <NavTrigger />
          <Crumbs />
          <HeaderActions />
        </Header>
        {children}
      </Main>
    </Shell>
  );
}
