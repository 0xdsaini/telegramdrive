/**
 * @typedef {'connecting'|'sign_in'|'pick_group'|'syncing'|'drive'} AppPhase
 */

/** @returns {AppPhase} */
export function getAppPhase({
  clientStatus,
  isConnected,
  selectedChatId,
  isFileStructureLoaded,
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
  if (!isFileStructureLoaded) {
    return 'syncing';
  }
  return 'drive';
}