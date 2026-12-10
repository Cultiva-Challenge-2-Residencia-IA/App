export async function deleteAccountAfterAiCleanup(
  deleteAiHistory: () => Promise<unknown>,
  removeProfilePhoto: () => Promise<unknown>,
  deleteAccount: () => Promise<unknown>,
) {
  await deleteAiHistory()
  await removeProfilePhoto()
  await deleteAccount()
}
