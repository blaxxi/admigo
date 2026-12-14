import { http, HttpResponse } from "msw";

export function getTemplateMockHandler() {
  return http.get("http://localhost:8000/items", () => HttpResponse.json([]));
}
