import { createRestAdapter } from "../../src/openapi/rest-adapter.js";
import { makeResource, restConfig } from "../factories.js";
import { httpContract } from "./http-contract.js";

httpContract("REST", (options) => {
  const adapter = createRestAdapter(restConfig(), options);
  const resource = makeResource({ path: "/products" });
  return (signal) => adapter.get(resource, 1, { signal });
});
