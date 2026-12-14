import { QueryClient } from "@tanstack/react-query";
import { describe, expect, it, vi } from "vitest";
import { refreshSignedImages } from "../../../src/shared/api/signed-urls";

describe("signed images", () => {
  it("should_refetch_shown_records_once_when_a_signed_image_has_expired", async () => {
    const client = new QueryClient();
    const invalidate = vi.spyOn(client, "invalidateQueries").mockResolvedValue();
    const stop = refreshSignedImages(client);
    const image = document.createElement("img");
    document.body.append(image);

    image.src = "/missing.jpg?expires=1&signature=abc";
    await vi.waitFor(() => expect(invalidate).toHaveBeenCalledOnce());
    image.dispatchEvent(new Event("error"));

    expect(invalidate).toHaveBeenCalledOnce();
    stop();
    image.remove();
  });
});
