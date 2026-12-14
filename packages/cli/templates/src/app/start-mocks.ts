if (import.meta.env.MODE === "mock") {
  const { startMocks } = await import("./mocks");
  await startMocks();
}
