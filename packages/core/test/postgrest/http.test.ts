import { createTransport } from "../../src/postgrest/transport.js";
import { httpContract } from "../transport/http-contract.js";

httpContract("PostgREST", (options) => {
  const transport = createTransport("https://api.test", options);
  return (signal) => transport.send({ path: "/products", method: "GET", call: { signal } });
});
