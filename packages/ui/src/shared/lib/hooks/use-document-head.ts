import { useEffect } from "react";

const ADMIGO_ICON = `data:image/svg+xml,${encodeURIComponent(
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><rect width="32" height="32" rx="7" fill="#3959da"/><path fill="#ffffff" fill-rule="evenodd" transform="translate(4.5 4.5) scale(0.72)" d="M14 4a12 12 0 0 1 8 3.06V4h8v24h-8v-3.06A12 12 0 1 1 14 4ZM10 10v12h12V10Z"/></svg>',
)}`;

const NO_INDEX = "noindex, nofollow";

export function useDocumentHead(title: string, favicon: string | undefined): void {
  useEffect(() => {
    document.title = title;
  }, [title]);
  useEffect(() => {
    if (document.querySelector('meta[name="robots"]') !== null) return;
    const meta = document.createElement("meta");
    meta.name = "robots";
    meta.content = NO_INDEX;
    meta.dataset.admigo = "";
    document.head.append(meta);
  }, []);
  useEffect(() => {
    const own = document.querySelector('link[rel="icon"]:not([data-admigo])');
    if (favicon === undefined && own !== null) return;
    let link = document.querySelector<HTMLLinkElement>('link[rel="icon"][data-admigo]');
    if (link === null) {
      link = document.createElement("link");
      link.rel = "icon";
      link.dataset.admigo = "";
      document.head.append(link);
    }
    link.href = favicon ?? ADMIGO_ICON;
  }, [favicon]);
}
