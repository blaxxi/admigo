export const DEV_REQUEST_HEADER = "x-admigo-dev";

export function devRequestHeaders(): Record<string, string> {
    return import.meta.env.DEV && import.meta.env.VITE_API_URL?.startsWith("/")
        ? { [DEV_REQUEST_HEADER]: "1" }
        : {};
}
