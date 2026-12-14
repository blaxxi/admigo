import type { AdminError } from "@admigo/core";
import type { PasswordForm } from "./password";
import type { RememberOption } from "./vault";

export interface CredentialLimits {
  readonly identifier?: number;
  readonly password?: number;
}

export interface AuthUser {
  readonly id?: string | number;
  readonly name: string;
  readonly email?: string;
  readonly role?: string;
  readonly avatarUrl?: string;
}

export type SignInOption =
  | {
      readonly kind: "password";
      readonly identifier: "email" | "username";
      readonly remember: boolean;
      readonly forgot?: string;
      readonly maxLength?: CredentialLimits;
    }
  | { readonly kind: "apiKey"; readonly remember?: boolean }
  | { readonly kind: "redirect"; readonly provider?: string };

export interface ExternalSignIn {
  readonly kind: "external";
  readonly signOutUrl?: string;
  readonly label?: string;
  readonly ended?: { readonly title?: string; readonly description?: string };
}

export type SignInMethod =
  | SignInOption
  | { readonly kind: "choice"; readonly options: readonly SignInOption[] }
  | ExternalSignIn;

export type SignInInput =
  | {
      readonly kind: "password";
      readonly identifier: string;
      readonly password: string;
      readonly remember?: boolean;
      readonly extra?: Readonly<Record<string, string>>;
    }
  | { readonly kind: "apiKey"; readonly key: string; readonly remember?: boolean }
  | {
      readonly kind: "redirect";
      readonly returnTo: string;
      readonly callbackUrl: string;
      readonly popup?: boolean;
      readonly provider?: string;
    };

export type RequestValues = Readonly<Record<string, string>>;

export interface AuthMechanism {
  readonly method: SignInMethod;
  readonly credentials?: RequestCredentials;
  readonly login: (input: SignInInput) => Promise<void>;
  readonly logout: () => Promise<void>;
  readonly currentUser: () => Promise<AuthUser | undefined>;
  readonly headers: () => Promise<RequestValues>;
  readonly query: () => Promise<RequestValues>;
  readonly refresh: (error: AdminError) => Promise<boolean>;
  readonly completeLogin?: (callbackUrl: string) => Promise<string>;
}

export type TokenStorage = "memory" | "session" | "local";

export interface UserSource {
  readonly url: string;
  readonly path?: string;
  readonly map?: (raw: unknown) => AuthUser | undefined;
}

interface Endpoints {
  readonly baseUrl: string;
  readonly fetch?: typeof fetch;
}

export interface SessionAuthConfig extends Endpoints, PasswordForm {
  readonly kind: "session";
  readonly preset?: "sanctum" | "betterAuth";
  readonly login?: string;
  readonly logout?: string;
  readonly logoutMethod?: "POST" | "DELETE";
  readonly me?: string | UserSource;
  readonly csrf?:
    | {
        readonly url?: string;
        readonly cookie: string;
        readonly header: string;
        readonly expiredStatus?: number;
      }
    | false;
}

export interface TokenRedirect {
  readonly start: string;
  readonly providers?: readonly string[];
  readonly token?: string;
  readonly query?: Readonly<Record<string, string>>;
}

export interface TokenRemember extends RememberOption {
  readonly field?: string;
}

export interface TokenAuthConfig extends Endpoints, Omit<PasswordForm, "remember"> {
  readonly kind: "token";
  readonly remember?: string | TokenRemember;
  readonly login?: string;
  readonly redirect?: TokenRedirect;
  readonly refresh?: string;
  readonly logout?: string;
  readonly logoutMethod?: "POST" | "DELETE";
  readonly me: string | UserSource;
  readonly tokens?: {
    readonly access?: string;
    readonly refresh?: string;
    readonly expiresIn?: string;
  };
  readonly scheme?: string;
  readonly storage?: TokenStorage;
}

export interface BasicAuthConfig extends Endpoints {
  readonly kind: "basic";
  readonly me: string | UserSource;
  readonly forgot?: string;
  readonly storage?: TokenStorage;
  readonly remember?: RememberOption;
}

export interface ApiKeyAuthConfig extends Endpoints {
  readonly kind: "apiKey";
  readonly me: string | UserSource;
  readonly name: string;
  readonly in?: "header" | "query";
  readonly prefix?: string;
  readonly storage?: TokenStorage;
  readonly remember?: RememberOption;
}

export interface OidcAuthConfig {
  readonly kind: "oidc";
  readonly issuer: string;
  readonly clientId: string;
  readonly scope?: string;
  readonly provider?: string;
  readonly me?: "claims" | "userinfo" | UserSource;
  readonly storage?: TokenStorage;
  readonly endSession?: boolean;
  readonly fetch?: typeof fetch;
}

export interface GatewayAuthConfig extends Endpoints, Omit<ExternalSignIn, "kind"> {
  readonly kind: "gateway";
  readonly me: string | UserSource;
}

export type AuthConfig =
  | SessionAuthConfig
  | TokenAuthConfig
  | BasicAuthConfig
  | ApiKeyAuthConfig
  | OidcAuthConfig
  | GatewayAuthConfig;

export type AuthChoice = readonly [AuthConfig | AuthMechanism, ...(AuthConfig | AuthMechanism)[]];
