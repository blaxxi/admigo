import { Header, Main, Shell, Sidebar } from "@admigo/ui";
import type { AdmigoLayoutProps } from "@admigo/ui";
import type { ReactElement } from "react";

export function Layout({ children }: AdmigoLayoutProps): ReactElement {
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
