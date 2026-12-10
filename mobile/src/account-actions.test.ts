import { describe, expect, it } from "vitest"
import { deleteAccountAfterAiCleanup } from "./account-actions"

describe("account deletion", () => {
  it("does not delete the profile photo or account if AI history cleanup fails", async () => {
    const calls: string[] = []

    await expect(
      deleteAccountAfterAiCleanup(
        async () => {
          calls.push("ai")
          throw new Error("AI cleanup unavailable")
        },
        async () => {
          calls.push("photo")
        },
        async () => {
          calls.push("account")
        },
      ),
    ).rejects.toThrow("AI cleanup unavailable")

    expect(calls).toEqual(["ai"])
  })
})
