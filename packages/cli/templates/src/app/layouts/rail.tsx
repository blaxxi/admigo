import { Header, IconRail, Main, SectionPanel, Shell } from "@admigo/ui";
import type { AdmigoLayoutProps } from "@admigo/ui";
import type { ReactElement } from "react";

export function Layout({ children }: AdmigoLayoutProps): ReactElement {
  return (
    <Shell>
      <IconRail />
      <SectionPanel />
      <Main>
        <Header />
        {children}
      </Main>
    </Shell>
  );
}
