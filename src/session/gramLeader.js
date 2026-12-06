import { resolveTelegramFile } from '../utils/telegramFileResolver';
import {
  mimeTypeFromTelegramContent,
  isStreamableMimeType,
  isAudioPlayback,
} from '../utils/mimeTypes';
import { ensureDocumentRegistered } from '../mtproto/refreshDocumentReference';
import {
  enableStreamBridgeHost,
  disableStreamBridgeHost,
  setStreamBridgeClient,
  notifyServiceWorkerGramLeader,
  clearServiceWorkerGramLeader,
} from '../utils/streamBridge';
import { startLeaderRpcServer, stopLeaderRpcServer } from './leaderRpc';

const LEADER_HEARTBEAT_MS = 4000;
let leaderHeartbeatTimer = null;

function startLeaderHeartbeat() {
  stopLeaderHeartbeat();
  notifyServiceWorkerGramLeader(true);
  leaderHeartbeatTimer = setInterval(() => {
    notifyServiceWorkerGramLeader(true);
  }, LEADER_HEARTBEAT_MS);
}

function stopLeaderHeartbeat() {
  if (leaderHeartbeatTimer) {
    clearInterval(leaderHeartbeatTimer);
    leaderHeartbeatTimer = null;
  }
}

function displayNameFromMessage(message, fallback = 'video') {
  const doc = message?.content?.document;
  const name = doc?.file_name || doc?.document?.file_name;
  if (name) {
    return name;
  }
  const video = message?.content?.video;
  if (video?.file_name) {
    return video.file_name;
  }
  return fallback;
}

/**
 * Drive tab: sole MTProto + stream host + leader RPC.
 * @param {*} telegramClient TDLib compat / Gram shim
 */
export function startGramLeaderSession(telegramClient) {
  stopGramLeaderSession();
  enableStreamBridgeHost();
  setStreamBridgeClient(telegramClient);
  startLeaderHeartbeat();

  startLeaderRpcServer(async (type, payload) => {
    if (type === 'PING') {
      return { ok: true };
    }
    if (type === 'RESOLVE_MEDIA') {
      const chatId = Number(payload?.chatId);
      const messageId = Number(payload?.messageId);
      const titleHint = payload?.title;
      if (!Number.isFinite(chatId) || !Number.isFinite(messageId)) {
        throw new Error('Invalid play URL (missing chat or message id).');
      }
      const resolved = await resolveTelegramFile(
        telegramClient,
        chatId,
        titleHint,
        messageId,
      );
      const fileName = titleHint || displayNameFromMessage(resolved.message, 'video');
      const mimeType = mimeTypeFromTelegramContent(resolved.message, fileName);
      if (!isStreamableMimeType(mimeType)) {
        throw new Error(`This file cannot be streamed: ${fileName}`);
      }
      if (telegramClient?._gram) {
        await ensureDocumentRegistered(
          telegramClient._gram,
          chatId,
          messageId,
          resolved.fileId,
        );
      }
      return {
        fileId: resolved.fileId,
        size: resolved.size,
        mimeType,
        fileName,
        messageId: resolved.messageId,
        chatId,
        audioOnly: isAudioPlayback(fileName, resolved.message),
      };
    }
    throw new Error(`Unknown leader RPC: ${type}`);
  });
}

export function stopGramLeaderSession() {
  stopLeaderHeartbeat();
  stopLeaderRpcServer();
  disableStreamBridgeHost();
  clearServiceWorkerGramLeader();
}