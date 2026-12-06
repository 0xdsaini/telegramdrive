/**
 * @typedef {'connecting'|'sign_in'|'pick_group'|'syncing'|'drive'} AppPhase
 */

/** @returns {AppPhase} */
export function getAppPhase({
  clientStatus,
  isConnected,
  selectedChatId,
  isFileStructureLoaded,
  isThumbsStoreLoaded,
}) {
  if (clientStatus === 'connecting') {
    return 'connecting';
  }
  if (!isConnected) {
    return 'sign_in';
  }
  if (!selectedChatId) {
    return 'pick_group';
  }
  if (!isFileStructureLoaded || !isThumbsStoreLoaded) {
    return 'syncing';
  }
  return 'drive';
}