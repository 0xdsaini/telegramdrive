export function deleteFileConfirmMessage(fileName, isDryModeEnabled) {
  if (isDryModeEnabled) {
    return `Remove "${fileName}" from this folder?\n\nDry Mode is on — the file stays in your Telegram chat; only your folder list changes.`;
  }
  return `Remove "${fileName}" from this folder and delete it from your Telegram group?`;
}

export function deleteFolderConfirmMessage(folderName, isDryModeEnabled) {
  if (isDryModeEnabled) {
    return `Remove the folder "${folderName}" and its contents from your drive view?\n\nDry Mode is on — messages stay in your Telegram chat.`;
  }
  return `Delete the folder "${folderName}" and remove its files from your Telegram group?`;
}