import type {
  AxiosLikeInstance,
  AxiosLikeRequestConfig,
  AxiosLikeResponse,
} from "../../src/transport/axios.js";

export type FakeAxiosHandler = (config: AxiosLikeRequestConfig) => Promise<AxiosLikeResponse>;

export interface FakeAxios {
  instance: AxiosLikeInstance;
  configs: AxiosLikeRequestConfig[];
}

const encoder = new TextEncoder();

export function bytesOf(text: string): ArrayBuffer {
  return encoder.encode(text).buffer;
}

export function jsonReply(body: unknown, status = 200): AxiosLikeResponse {
  return {
    status,
    statusText: "",
    headers: { "content-type": "application/json" },
    data: bytesOf(JSON.stringify(body)),
  };
}

export function fakeAxios(handler: FakeAxiosHandler): FakeAxios {
  const configs: AxiosLikeRequestConfig[] = [];
  const instance: AxiosLikeInstance = {
    request: <T = unknown>(config: AxiosLikeRequestConfig) => {
      configs.push(config);
      return handler(config) as Promise<AxiosLikeResponse<T>>;
    },
  };
  return { instance, configs };
}
