import { useRouter } from "@tanstack/react-router";
import { leaveTo, pageLocation, safeHref, webUrl } from "@/shared/lib";

export { pageLocation };

function withinBase(path: string, base: string): string {
  const root = base.replace(/\/+$/, "");
  if (root === "" || (path !== root && !path.startsWith(`${root}/`))) return path;
  return path.slice(root.length) || "/";
}

export function useNavigateTo(): (href: string) => void {
  const router = useRouter();
  return (href) => {
    if (safeHref(href) === undefined) return;
    if (webUrl(href) !== undefined) {
      leaveTo(href);
      return;
    }
    const place = pageLocation(href);
    void router.navigate({ ...place, to: withinBase(place.to, router.basepath) });
  };
}
